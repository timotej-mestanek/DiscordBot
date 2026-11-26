using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

// Chat statistics for Streamer.bot.
//
// SETUP: one action with this script and TWO triggers:
//   - Twitch > Chat Message   -> counts every message (has userId in args)
//   - Core > Timer, 5 minutes -> flush: ONE POST with all users (no userId in args)
//
// LIVE-ONLY COUNTING: create two tiny actions (Set Global Variable, persisted):
//   - trigger Twitch > Stream Online  -> n4jtStreamLive = true
//   - trigger Twitch > Stream Offline -> n4jtStreamLive = false
// While it is not "true", chat messages are ignored (the flush still runs).
//
// METRICS PER USER (counters, no message texts are stored)
//   messageCount, wordCount, emoteCount, profanityCount        (as before)
//   mentionCount     @mentions (the automatic @ in a reply is not counted)
//   replyCount       messages that are replies
//   commandCount     messages starting with "!"
//   linkCount        URLs (http(s)://... or www....)
//   questionCount    messages containing a "?"
//   capsCount        messages that are mostly UPPERCASE
//   isSubscriber / isVip / isModerator   (as seen on the user's last counted message)
// METRICS PER BATCH
//   minutes          messages per UTC minute -> peak messages/min, activity heatmap, ...
//
// FLOW
//   message  -> Pending (per user, saved in the persistent variable n4jtChatStatsState)
//   flush    -> Pending is packed into batches (max MaxUsersPerBatch users each, normally ONE)
//            -> the full JSON of each batch is written to the Streamer.bot log
//            -> POST to the API
//            -> success: batch removed (counters start from zero again)
//            -> failure: batch stays saved in n4jtChatStatsState and is retried on the next flush
public class CPHInline
{
    private const string TokenVariable = "n4jtStreamerBotToken";
    private const string StateVariable = "n4jtChatStatsState";
    private const string WordDatasetVariable = "n4jtChatStatsWordDataset";
    private const string ExtraEmotesVariable = "n4jtChatStatsExtraEmotes";
    private const string MetricsEndpoint =
        "https://najtik.stream/api/integrations/streamerbot/chat-metrics";
    private const string EmotesEndpoint = "https://najtik.stream/emotes-map.json";
    private const int MaxCount = 1_000_000;

    // Messages are counted only while the stream is live. The variable is set by two tiny
    // actions: Twitch > Stream Online -> n4jtStreamLive = true, Stream Offline -> false.
    private const string StreamLiveVariable = "n4jtStreamLive";

    // What to do when n4jtStreamLive is missing or not true/false (not set up yet).
    private const bool CountWhenLiveStatusUnknown = true;

    // Words shorter than this (letters/digits, apostrophes ignored) are not counted.
    // 2 = single-letter "words" (a, k, x, 5...) are skipped. Set to 1 to count everything.
    private const int MinWordLength = 2;

    // Commands ("!something") are counted in commandCount and messageCount only.
    // true = also analyse their text (words, emotes, profanity, links, ...).
    private const bool AnalyzeCommandText = false;

    // CAPS message: at least MinCapsLetters letters and at least CapsRatio of them uppercase.
    // Emotes, links and @mentions are removed first.
    private const int MinCapsLetters = 5;
    private const double CapsRatio = 0.7;

    private static bool liveStatusWarned;

    // Saved state layout version. Bump when the state classes change.
    // Versions MinCompatibleStateVersion..StateVersion are loaded as they are.
    private const int StateVersion = 3;
    private const int MinCompatibleStateVersion = 2;

    // One POST normally holds all users; split only if a single request would get huge.
    private const int MaxUsersPerBatch = 500;
    private const int MaxUsersPerStoredBatch = 10_000;
    private const int MaxMinuteBuckets = 10_000;

    // Safety cap so a long server outage can't grow the saved state forever.
    // The full JSON of dropped batches is written to the log first.
    private const int MaxInFlightBatches = 50;

    // Emote map refresh + validation.
    private const int EmotesRefreshSeconds = 60;
    private const int EmotesFirstLoadRetrySeconds = 10;
    private const int MaxEmotesJsonChars = 10_000_000;
    private const int MaxEmoteNameLength = 100;

    private static readonly object StateLock = new object();
    private static readonly object DatasetLock = new object();
    private static readonly object EmotesLock = new object();
    private static readonly object ExtraEmotesLock = new object();
    private static readonly object FlushLock = new object();
    private static readonly object LoggedLock = new object();
    private static readonly HttpClient Http = CreateHttpClient();
    private static readonly HashSet<string> NoEmotes = new HashSet<string>(StringComparer.Ordinal);
    private static readonly DateTime Epoch = new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc);

    private static readonly Regex WordRegex = new Regex(
        @"[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*",
        RegexOptions.CultureInvariant);
    private static readonly Regex LinkRegex = new Regex(
        @"(?<!\S)(?:https?://|www\.)\S+",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
    private static readonly Regex MentionRegex = new Regex(
        @"(?<![\w@])@\w{2,25}",
        RegexOptions.CultureInvariant);

    private static StatsState state;
    private static bool stateLoaded;
    private static string lastStoredState;

    // Batches whose full JSON was already written to the log (avoids log spam on retries).
    private static readonly HashSet<string> LoggedBatches = new HashSet<string>();

    private static string cachedWordDataset;
    private static List<Regex> cachedWordPatterns;

    private static Dictionary<string, HashSet<string>> emotesByUser =
        new Dictionary<string, HashSet<string>>(StringComparer.OrdinalIgnoreCase);
    private static DateTime emotesExpireAt = DateTime.MinValue;
    private static bool emotesRefreshing;
    private static bool emotesLoaded;
    private static string lastEmotesJson;
    private static string lastEmotesEtag;

    private static string cachedExtraEmotesRaw;
    private static HashSet<string> cachedExtraEmotes = NoEmotes;

    private enum SendResult
    {
        Sent,
        Retry,
        Drop
    }

    public bool Execute()
    {
        if (TryGetArgument(args, "userId", out string userId))
        {
            return RecordMessage(userId);
        }

        return FlushMetrics();
    }

    // ------------------------------------------------------------------
    // Recording
    // ------------------------------------------------------------------

    private bool RecordMessage(string userId)
    {
        // Offline chat is not counted at all (flush still runs, so leftovers get sent).
        if (!IsStreamLive())
        {
            return true;
        }

        if (!IsTwitchUserId(userId))
        {
            CPH.LogError("Chat stats: Twitch chat trigger did not provide a valid userId.");
            return false;
        }
        if (!TryGetArgument(args, "message", out string message) &&
            !TryGetArgument(args, "messageStripped", out message))
        {
            CPH.LogError("Chat stats: Twitch chat trigger did not provide a message.");
            return false;
        }

        string displayName;
        if (!TryGetArgument(args, "userName", out displayName) &&
            !TryGetArgument(args, "displayName", out displayName) &&
            !TryGetArgument(args, "user_name", out displayName) &&
            !TryGetArgument(args, "username", out displayName))
        {
            displayName = userId;
        }
        displayName = displayName.Trim();
        if (displayName.Length > 80)
        {
            displayName = displayName.Substring(0, 80);
        }

        bool isCommand = message.TrimStart().StartsWith("!", StringComparison.Ordinal);
        bool isReply = IsReply();
        bool isSubscriber = ReadBoolArgument("isSubscribed");
        bool isVip = ReadBoolArgument("isVip");
        bool isModerator = ReadBoolArgument("isModerator");

        int commandCount = isCommand ? 1 : 0;
        int replyCount = isReply ? 1 : 0;
        int emoteCount = 0;
        int wordCount = 0;
        int profanityCount = 0;
        int mentionCount = 0;
        int linkCount = 0;
        int questionCount = 0;
        int capsCount = 0;

        if (!isCommand || AnalyzeCommandText)
        {
            List<Regex> wordPatterns = GetWordPatterns();

            string username = displayName.ToLowerInvariant();
            HashSet<string> userEmotes = GetUserEmotes(username);
            HashSet<string> extraEmotes = GetExtraEmotes();
            emoteCount = StripEmotes(message, userEmotes, extraEmotes, out string textWithoutEmotes);

            mentionCount = CountMentions(textWithoutEmotes, isReply);
            linkCount = LinkRegex.Matches(textWithoutEmotes).Count;
            questionCount = message.IndexOf('?') >= 0 ? 1 : 0;

            // Links and @mentions are not "words" and must not trigger profanity or CAPS.
            string plainText = RemoveLinksAndMentions(textWithoutEmotes);
            wordCount = CountWords(plainText);
            profanityCount = CountDatasetMatches(plainText, wordPatterns);
            capsCount = IsCapsMessage(plainText) ? 1 : 0;
        }

        long minuteKey = (long)Math.Floor((DateTime.UtcNow - Epoch).TotalMinutes);

        lock (StateLock)
        {
            if (!LoadState())
            {
                return false;
            }

            if (!state.Pending.TryGetValue(userId, out UserMetrics metrics))
            {
                metrics = new UserMetrics();
                state.Pending[userId] = metrics;
            }

            if (!CanAdd(metrics.MessageCount, 1) ||
                !CanAdd(metrics.WordCount, wordCount) ||
                !CanAdd(metrics.ProfanityCount, profanityCount) ||
                !CanAdd(metrics.EmoteCount, emoteCount) ||
                !CanAdd(metrics.MentionCount, mentionCount) ||
                !CanAdd(metrics.ReplyCount, replyCount) ||
                !CanAdd(metrics.CommandCount, commandCount) ||
                !CanAdd(metrics.LinkCount, linkCount) ||
                !CanAdd(metrics.QuestionCount, questionCount) ||
                !CanAdd(metrics.CapsCount, capsCount))
            {
                CPH.LogError(
                    "Chat stats: pending counts exceeded the supported integer range for user " +
                    userId + ".");
                return false;
            }

            metrics.DisplayName = displayName;
            metrics.MessageCount += 1;
            metrics.WordCount += wordCount;
            metrics.ProfanityCount += profanityCount;
            metrics.EmoteCount += emoteCount;
            metrics.MentionCount += mentionCount;
            metrics.ReplyCount += replyCount;
            metrics.CommandCount += commandCount;
            metrics.LinkCount += linkCount;
            metrics.QuestionCount += questionCount;
            metrics.CapsCount += capsCount;
            metrics.IsSubscriber = isSubscriber;
            metrics.IsVip = isVip;
            metrics.IsModerator = isModerator;

            // Chat activity per UTC minute (peak messages/min, heatmaps, ... on the server).
            state.PendingMinutes.TryGetValue(minuteKey, out int bucket);
            if (bucket < MaxCount)
            {
                state.PendingMinutes[minuteKey] = bucket + 1;
            }

            SaveState();
        }

        return true;
    }

    // ------------------------------------------------------------------
    // Flushing
    // ------------------------------------------------------------------

    private bool FlushMetrics()
    {
        // Skip if a previous flush is still running (slow server, short timer interval).
        if (!Monitor.TryEnter(FlushLock))
        {
            CPH.LogDebug("Chat stats: previous flush still running, skipping this one.");
            return true;
        }

        try
        {
            return FlushMetricsCore();
        }
        finally
        {
            Monitor.Exit(FlushLock);
        }
    }

    private bool FlushMetricsCore()
    {
        List<MetricBatch> batches;
        lock (StateLock)
        {
            if (!LoadState())
            {
                return false;
            }

            // Pack everything collected since the last flush into batch(es).
            if (state.Pending.Count > 0)
            {
                DateTime createdAt = DateTime.UtcNow;
                List<MinuteBucket> minutes = BuildMinuteBuckets(state.PendingMinutes);
                bool minutesAttached = false;
                MetricBatch batch = null;

                foreach (KeyValuePair<string, UserMetrics> entry in state.Pending)
                {
                    if (batch == null || batch.Users.Count >= MaxUsersPerBatch)
                    {
                        batch = new MetricBatch
                        {
                            EventId = "chat-stats-" + Guid.NewGuid().ToString("N"),
                            CreatedAt = createdAt,
                            Users = new List<UserBatchEntry>(),
                            Minutes = new List<MinuteBucket>()
                        };

                        // The per-minute activity belongs to the whole window: send it once.
                        if (!minutesAttached)
                        {
                            batch.Minutes = minutes;
                            minutesAttached = true;
                        }

                        state.InFlight.Add(batch);
                    }

                    UserMetrics m = entry.Value;
                    batch.Users.Add(new UserBatchEntry
                    {
                        UserId = entry.Key,
                        DisplayName = m.DisplayName,
                        MessageCount = m.MessageCount,
                        WordCount = m.WordCount,
                        ProfanityCount = m.ProfanityCount,
                        EmoteCount = m.EmoteCount,
                        MentionCount = m.MentionCount,
                        ReplyCount = m.ReplyCount,
                        CommandCount = m.CommandCount,
                        LinkCount = m.LinkCount,
                        QuestionCount = m.QuestionCount,
                        CapsCount = m.CapsCount,
                        IsSubscriber = m.IsSubscriber,
                        IsVip = m.IsVip,
                        IsModerator = m.IsModerator,
                    });
                }
                state.Pending.Clear();
            }
            state.PendingMinutes.Clear();

            // Too many unsent batches: drop the oldest, but log their full JSON first.
            while (state.InFlight.Count > MaxInFlightBatches)
            {
                MetricBatch oldest = state.InFlight[0];
                CPH.LogError(
                    "Chat stats: too many unsent batches, dropping the oldest. Backup of its data: " +
                    BuildPayloadJson(oldest));
                state.InFlight.RemoveAt(0);
                ForgetLogged(oldest.EventId);
            }

            SaveState();
            batches = new List<MetricBatch>(state.InFlight);
        }

        if (batches.Count == 0)
        {
            return true;
        }

        string token = CPH.GetGlobalVar<string>(TokenVariable, true);
        if (string.IsNullOrWhiteSpace(token))
        {
            CPH.LogError(
                "Chat stats: persistent global variable n4jtStreamerBotToken is missing. " +
                "Data stays saved and will be sent once the token is set.");
            return false;
        }

        bool succeeded = true;
        foreach (MetricBatch batch in batches)
        {
            SendResult result = PostBatch(token, batch);
            if (result == SendResult.Retry)
            {
                // Server/network/auth problem: stop, keep order, try again on the next flush.
                succeeded = false;
                break;
            }

            // Sent, or permanently rejected (retrying would never help): remove it.
            lock (StateLock)
            {
                if (!LoadState())
                {
                    succeeded = false;
                    continue;
                }

                state.InFlight.RemoveAll(
                    pending => pending.EventId == batch.EventId);
                SaveState();
            }
            ForgetLogged(batch.EventId);

            if (result == SendResult.Drop)
            {
                succeeded = false;
            }
        }

        return succeeded;
    }

    private List<MinuteBucket> BuildMinuteBuckets(Dictionary<long, int> pendingMinutes)
    {
        var keys = new List<long>(pendingMinutes.Keys);
        keys.Sort();

        var buckets = new List<MinuteBucket>(keys.Count);
        foreach (long key in keys)
        {
            buckets.Add(new MinuteBucket
            {
                Minute = Epoch.AddMinutes(key),
                Messages = pendingMinutes[key]
            });
        }
        return buckets;
    }

    private string BuildPayloadJson(MetricBatch batch)
    {
        var users = new List<object>();
        foreach (UserBatchEntry user in batch.Users)
        {
            users.Add(new
            {
                userId = user.UserId,
                displayName = user.DisplayName,
                messageCount = user.MessageCount,
                wordCount = user.WordCount,
                profanityCount = user.ProfanityCount,
                emoteCount = user.EmoteCount,
                mentionCount = user.MentionCount,
                replyCount = user.ReplyCount,
                commandCount = user.CommandCount,
                linkCount = user.LinkCount,
                questionCount = user.QuestionCount,
                capsCount = user.CapsCount,
                isSubscriber = user.IsSubscriber,
                isVip = user.IsVip,
                isModerator = user.IsModerator,
            });
        }

        var minutes = new List<object>();
        if (batch.Minutes != null)
        {
            foreach (MinuteBucket bucket in batch.Minutes)
            {
                minutes.Add(new
                {
                    minute = bucket.Minute.ToUniversalTime().ToString(
                        "yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture),
                    messages = bucket.Messages,
                });
            }
        }

        var payload = new
        {
            eventId = batch.EventId,
            platform = "twitch",
            sentAt = batch.CreatedAt.ToUniversalTime().ToString("o", CultureInfo.InvariantCulture),
            minutes = minutes,
            users = users,
        };

        return JsonConvert.SerializeObject(payload);
    }

    private SendResult PostBatch(string token, MetricBatch batch)
    {
        string json = BuildPayloadJson(batch);
        int userCount = batch.Users.Count;

        // Full JSON goes to the log once per batch = your backup if something goes wrong.
        bool firstAttempt;
        lock (LoggedLock)
        {
            firstAttempt = LoggedBatches.Add(batch.EventId);
        }

        if (firstAttempt)
        {
            CPH.LogInfo(
                "Chat stats: sending batch " + batch.EventId + " with " +
                userCount.ToString(CultureInfo.InvariantCulture) + " users: " + json);
        }
        else
        {
            CPH.LogInfo(
                "Chat stats: retrying batch " + batch.EventId + " (" +
                userCount.ToString(CultureInfo.InvariantCulture) + " users).");
        }

        using (var request = new HttpRequestMessage(HttpMethod.Post, MetricsEndpoint))
        {
            request.Headers.Authorization =
                new AuthenticationHeaderValue("Bearer", token);
            request.Content = new StringContent(json, Encoding.UTF8, "application/json");

            try
            {
                using (HttpResponseMessage response =
                    Http.SendAsync(request).GetAwaiter().GetResult())
                {
                    int status = (int)response.StatusCode;

                    if (response.IsSuccessStatusCode)
                    {
                        CPH.LogInfo(
                            "Chat stats: batch " + batch.EventId + " sent OK (HTTP " +
                            status.ToString(CultureInfo.InvariantCulture) + ", " +
                            userCount.ToString(CultureInfo.InvariantCulture) + " users).");
                        return SendResult.Sent;
                    }

                    string responseBody =
                        response.Content.ReadAsStringAsync().GetAwaiter().GetResult();

                    // The batch itself is bad: it will never be accepted.
                    if (status == 400 || status == 413 || status == 422)
                    {
                        CPH.LogError(
                            "Chat stats: API permanently rejected batch " + batch.EventId +
                            " (HTTP " + status.ToString(CultureInfo.InvariantCulture) +
                            "), dropping it. Response: " + responseBody +
                            " | Backup of its data: " + json);
                        return SendResult.Drop;
                    }

                    CPH.LogError(
                        "Chat stats: API returned HTTP " +
                        status.ToString(CultureInfo.InvariantCulture) + " for batch " +
                        batch.EventId + ", it stays saved and will be retried: " + responseBody);
                    return SendResult.Retry;
                }
            }
            catch (Exception ex)
            {
                CPH.LogError(
                    "Chat stats: request failed for batch " + batch.EventId +
                    ", it stays saved and will be retried: " + ex.Message);
                return SendResult.Retry;
            }
        }
    }

    private void ForgetLogged(string eventId)
    {
        lock (LoggedLock)
        {
            LoggedBatches.Remove(eventId);
        }
    }

    // ------------------------------------------------------------------
    // Profanity dataset
    // ------------------------------------------------------------------

    // Never fails: a missing dataset or a bad line only affects profanity counting,
    // messages/words/emotes are still recorded.
    private List<Regex> GetWordPatterns()
    {
        string dataset = CPH.GetGlobalVar<string>(WordDatasetVariable, true);

        lock (DatasetLock)
        {
            if (cachedWordPatterns != null && dataset == cachedWordDataset)
            {
                return cachedWordPatterns;
            }

            var compiledPatterns = new List<Regex>();

            if (string.IsNullOrWhiteSpace(dataset))
            {
                CPH.LogError(
                    "Chat stats: persistent global variable n4jtChatStatsWordDataset is missing. " +
                    "Profanity will be counted as 0 until it is set.");
            }
            else
            {
                string[] lines = dataset.Split(new[] { "\r\n", "\n" }, StringSplitOptions.None);
                for (int i = 0; i < lines.Length; i++)
                {
                    string line = lines[i].Trim();
                    if (line.Length == 0 || line.StartsWith("#", StringComparison.Ordinal))
                    {
                        continue;
                    }

                    string lineNumber = (i + 1).ToString(CultureInfo.InvariantCulture);
                    string term = line;
                    if (line.Contains("|"))
                    {
                        string[] fields = line.Split('|');
                        if (fields.Length != 3 ||
                            !Regex.IsMatch(fields[1].Trim(), "^[1-9][0-9]*$"))
                        {
                            CPH.LogError(
                                "Chat stats: invalid word dataset entry on line " +
                                lineNumber + ", skipping it.");
                            continue;
                        }
                        term = fields[2].Trim();
                    }

                    string normalizedTerm = Regex.Replace(Normalize(term), @"\s+", " ");
                    if (normalizedTerm.Length == 0)
                    {
                        CPH.LogError(
                            "Chat stats: empty word dataset entry on line " +
                            lineNumber + ", skipping it.");
                        continue;
                    }

                    string[] words = Regex.Split(normalizedTerm, "\\s+", RegexOptions.None);
                    string expression =
                        @"(?<![\p{L}\p{N}])" +
                        string.Join(@"\s+", Array.ConvertAll(words, Regex.Escape)) +
                        @"(?![\p{L}\p{N}])";
                    compiledPatterns.Add(
                        new Regex(expression, RegexOptions.CultureInvariant));
                }

                if (compiledPatterns.Count == 0)
                {
                    CPH.LogError("Chat stats: the word dataset contains no usable entries.");
                }
            }

            // Cached by dataset content, so errors above are logged once per change.
            cachedWordDataset = dataset;
            cachedWordPatterns = compiledPatterns;
            return compiledPatterns;
        }
    }

    // ------------------------------------------------------------------
    // Counting
    // ------------------------------------------------------------------

    // Counts words with at least MinWordLength letters/digits, so spam like
    // "a a a a a" or "k k k" adds nothing to the word count.
    private int CountWords(string message)
    {
        int count = 0;
        foreach (Match match in WordRegex.Matches(message))
        {
            int length = match.Value.Replace("'", "").Replace("’", "").Length;
            if (length >= MinWordLength)
            {
                count++;
            }
        }
        return count;
    }

    // @mentions in the text. In a reply Twitch puts an automatic "@user" at the start,
    // that one is not a real mention and is not counted.
    private int CountMentions(string text, bool isReply)
    {
        MatchCollection matches = MentionRegex.Matches(text);
        int count = matches.Count;

        if (isReply && count > 0)
        {
            int firstContentIndex = text.Length - text.TrimStart().Length;
            if (matches[0].Index == firstContentIndex)
            {
                count--;
            }
        }

        return count;
    }

    private string RemoveLinksAndMentions(string text)
    {
        string result = LinkRegex.Replace(text, " ");
        return MentionRegex.Replace(result, " ");
    }

    // "Shouting": enough letters and most of them uppercase.
    private bool IsCapsMessage(string plainText)
    {
        int letters = 0;
        int upper = 0;
        foreach (char character in plainText)
        {
            if (char.IsLetter(character))
            {
                letters++;
                if (char.IsUpper(character))
                {
                    upper++;
                }
            }
        }

        return letters >= MinCapsLetters && (double)upper / letters >= CapsRatio;
    }

    private bool IsReply()
    {
        if (ReadBoolArgument("isReply"))
        {
            return true;
        }

        foreach (KeyValuePair<string, object> entry in args)
        {
            if (entry.Key.StartsWith("reply.", StringComparison.Ordinal) &&
                entry.Value != null &&
                !string.IsNullOrWhiteSpace(Convert.ToString(entry.Value, CultureInfo.InvariantCulture)))
            {
                return true;
            }
        }

        return false;
    }

    private bool ReadBoolArgument(string name)
    {
        return TryGetArgument(args, name, out string value) && ParseBool(value);
    }

    private bool ParseBool(string value)
    {
        string text = value.Trim().ToLowerInvariant();
        return text == "true" || text == "1" || text == "yes";
    }

    private bool IsStreamLive()
    {
        object raw = CPH.GetGlobalVar<object>(StreamLiveVariable, true);
        string text = raw == null ? null : Convert.ToString(raw, CultureInfo.InvariantCulture);

        if (!string.IsNullOrWhiteSpace(text))
        {
            string value = text.Trim().ToLowerInvariant();
            if (value == "true" || value == "1" || value == "yes" || value == "on")
            {
                return true;
            }
            if (value == "false" || value == "0" || value == "no" || value == "off")
            {
                return false;
            }
        }

        if (!liveStatusWarned)
        {
            liveStatusWarned = true;
            CPH.LogWarn(
                "Chat stats: persistent global variable n4jtStreamLive is missing or is not " +
                "true/false. Set it with the Stream Online/Offline triggers. Until then " +
                (CountWhenLiveStatusUnknown ? "messages ARE counted." : "messages are NOT counted."));
        }

        return CountWhenLiveStatusUnknown;
    }

    private int CountDatasetMatches(string message, List<Regex> patterns)
    {
        if (patterns.Count == 0)
        {
            return 0;
        }

        string normalizedMessage = Normalize(message);
        int count = 0;
        foreach (Regex pattern in patterns)
        {
            count += pattern.Matches(normalizedMessage).Count;
        }
        return count;
    }

    // Single pass: split on whitespace, exact (case-sensitive) lookup in the emote sets.
    // Returns the emote count and the message with emote tokens removed.
    private int StripEmotes(
        string message,
        HashSet<string> userEmotes,
        HashSet<string> extraEmotes,
        out string textWithoutEmotes)
    {
        int count = 0;
        var kept = new StringBuilder(message.Length);
        foreach (string token in Regex.Split(message.Trim(), @"\s+"))
        {
            if (token.Length == 0)
            {
                continue;
            }

            if (userEmotes.Contains(token) || extraEmotes.Contains(token))
            {
                count++;
                continue;
            }

            if (kept.Length > 0)
            {
                kept.Append(' ');
            }
            kept.Append(token);
        }

        textWithoutEmotes = kept.ToString();
        return count;
    }

    private string Normalize(string value)
    {
        string decomposed = value.Normalize(NormalizationForm.FormD);
        var normalized = new StringBuilder(decomposed.Length);
        foreach (char character in decomposed)
        {
            if (CharUnicodeInfo.GetUnicodeCategory(character) !=
                UnicodeCategory.NonSpacingMark)
            {
                normalized.Append(character);
            }
        }
        return normalized.ToString().ToLowerInvariant().Trim();
    }

    // ------------------------------------------------------------------
    // Emotes
    // ------------------------------------------------------------------

    private HashSet<string> GetUserEmotes(string username)
    {
        RefreshEmotesMap();

        lock (EmotesLock)
        {
            if (emotesByUser.TryGetValue(username.Trim().ToLowerInvariant(), out HashSet<string> set))
            {
                return set;
            }
        }

        return NoEmotes;
    }

    private HashSet<string> GetExtraEmotes()
    {
        string raw = CPH.GetGlobalVar<string>(ExtraEmotesVariable, true);

        lock (ExtraEmotesLock)
        {
            if (raw == cachedExtraEmotesRaw)
            {
                return cachedExtraEmotes;
            }

            var parsed = new HashSet<string>(StringComparer.Ordinal);
            if (!string.IsNullOrWhiteSpace(raw))
            {
                try
                {
                    JArray names = JArray.Parse(raw);
                    foreach (JToken name in names)
                    {
                        if (name.Type == JTokenType.String)
                        {
                            string value = name.Value<string>();
                            if (IsValidEmoteName(value))
                            {
                                parsed.Add(value.Trim());
                            }
                        }
                    }
                }
                catch (JsonException ex)
                {
                    CPH.LogError(
                        "Chat stats: n4jtChatStatsExtraEmotes must be a JSON array of emote names: " +
                        ex.Message);
                }
            }

            cachedExtraEmotesRaw = raw;
            cachedExtraEmotes = parsed;
            return parsed;
        }
    }

    // Refreshes the map at most once per EmotesRefreshSeconds. The download happens
    // outside of any lock, so other messages keep using the previous (valid) map.
    private void RefreshEmotesMap()
    {
        lock (EmotesLock)
        {
            if (emotesRefreshing || DateTime.UtcNow < emotesExpireAt)
            {
                return;
            }
            emotesRefreshing = true;
        }

        bool ok = false;
        try
        {
            ok = DownloadAndValidateEmotes();
        }
        finally
        {
            lock (EmotesLock)
            {
                emotesRefreshing = false;
                int wait = (ok || emotesLoaded)
                    ? EmotesRefreshSeconds
                    : EmotesFirstLoadRetrySeconds;
                emotesExpireAt = DateTime.UtcNow.AddSeconds(wait);
            }
        }
    }

    // Returns true if the map is valid (new or unchanged). On any problem the
    // previous map stays in use.
    private bool DownloadAndValidateEmotes()
    {
        try
        {
            string json;
            string etag;
            using (var request = new HttpRequestMessage(HttpMethod.Get, EmotesEndpoint))
            {
                // Conditional request: only if we hold a valid map and its ETag.
                if (lastEmotesEtag != null && lastEmotesJson != null)
                {
                    request.Headers.TryAddWithoutValidation("If-None-Match", lastEmotesEtag);
                }

                using (HttpResponseMessage response =
                    Http.SendAsync(request).GetAwaiter().GetResult())
                {
                    // 304 Not Modified: the map is unchanged, still valid, no body to parse.
                    if (response.StatusCode == System.Net.HttpStatusCode.NotModified)
                    {
                        return true;
                    }

                    if (!response.IsSuccessStatusCode)
                    {
                        CPH.LogError(
                            "Chat stats: emote map request returned HTTP " +
                            ((int)response.StatusCode).ToString(CultureInfo.InvariantCulture) +
                            ", keeping the previous map.");
                        return false;
                    }

                    etag = response.Headers.ETag != null
                        ? response.Headers.ETag.ToString()
                        : null;
                    json = response.Content.ReadAsStringAsync().GetAwaiter().GetResult();
                }
            }

            if (string.IsNullOrWhiteSpace(json) || json.Length > MaxEmotesJsonChars)
            {
                CPH.LogError("Chat stats: emote map is empty or too large, keeping the previous map.");
                return false;
            }

            // Unchanged since the last valid download (server without ETag support).
            if (json == lastEmotesJson)
            {
                return true;
            }

            if (!TryBuildEmoteMap(
                json,
                out Dictionary<string, HashSet<string>> map,
                out string error))
            {
                CPH.LogError(
                    "Chat stats: emote map failed validation (" + error +
                    "), keeping the previous map.");
                return false;
            }

            lock (EmotesLock)
            {
                emotesByUser = map;
                emotesLoaded = true;
            }

            // Remember the ETag only for a map that passed validation, so a bad
            // file is never "cached" and gets re-downloaded next time.
            lastEmotesJson = json;
            lastEmotesEtag = etag;
            return true;
        }
        catch (Exception ex)
        {
            CPH.LogError(
                "Chat stats: could not refresh the emote map, keeping the previous map: " +
                ex.Message);
            return false;
        }
    }

    // Expected shape: { "<username>": [ { "t": "<emote name>", ... }, ... ], ... }
    private bool TryBuildEmoteMap(
        string json,
        out Dictionary<string, HashSet<string>> map,
        out string error)
    {
        map = null;
        error = null;

        JObject root = JToken.Parse(json) as JObject;
        if (root == null)
        {
            error = "root is not a JSON object";
            return false;
        }
        if (root.Count == 0)
        {
            error = "map contains no users";
            return false;
        }

        var result = new Dictionary<string, HashSet<string>>(StringComparer.OrdinalIgnoreCase);
        int totalEmotes = 0;
        int skippedItems = 0;

        foreach (JProperty user in root.Properties())
        {
            string key = user.Name.Trim().ToLowerInvariant();
            JArray items = user.Value as JArray;
            if (key.Length == 0 || items == null)
            {
                error = "entry '" + user.Name + "' is not a user mapped to an array";
                return false;
            }

            if (!result.TryGetValue(key, out HashSet<string> names))
            {
                names = new HashSet<string>(StringComparer.Ordinal);
                result[key] = names;
            }

            foreach (JToken item in items)
            {
                string name = null;
                JObject obj = item as JObject;
                if (obj != null && obj["t"] != null && obj["t"].Type == JTokenType.String)
                {
                    name = obj["t"].Value<string>();
                }

                if (!IsValidEmoteName(name))
                {
                    skippedItems++;
                    continue;
                }

                if (names.Add(name.Trim()))
                {
                    totalEmotes++;
                }
            }
        }

        if (totalEmotes == 0)
        {
            error = "map contains no valid emotes";
            return false;
        }

        if (skippedItems > 0)
        {
            CPH.LogWarn(
                "Chat stats: emote map contained " +
                skippedItems.ToString(CultureInfo.InvariantCulture) +
                " invalid emote entries, they were skipped.");
        }

        map = result;
        return true;
    }

    // Emotes are matched as whole whitespace-separated tokens, so a name that
    // contains whitespace could never match anyway.
    private bool IsValidEmoteName(string value)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return false;
        }

        string trimmed = value.Trim();
        if (trimmed.Length > MaxEmoteNameLength)
        {
            return false;
        }

        foreach (char character in trimmed)
        {
            if (char.IsWhiteSpace(character))
            {
                return false;
            }
        }

        return true;
    }

    // ------------------------------------------------------------------
    // State
    // ------------------------------------------------------------------

    private StatsState NewState()
    {
        return new StatsState { Version = StateVersion };
    }

    // The in-memory state is re-read whenever the persistent variable differs from
    // what this script last wrote, so clearing/editing n4jtChatStatsState takes effect.
    private bool LoadState()
    {
        string stored = CPH.GetGlobalVar<string>(StateVariable, true) ?? "";
        if (stateLoaded && stored == lastStoredState)
        {
            return true;
        }

        StatsState loaded;
        if (string.IsNullOrWhiteSpace(stored))
        {
            loaded = NewState();
        }
        else
        {
            try
            {
                loaded = JsonConvert.DeserializeObject<StatsState>(stored);
                if (loaded == null)
                {
                    throw new InvalidDataException("Saved stats are empty.");
                }
            }
            catch (Exception ex)
            {
                CPH.LogError(
                    "Chat stats: saved state is invalid; clear n4jtChatStatsState to reset it. " +
                    ex.Message);
                return false;
            }

            // Older compatible versions only lack the newer counters (they load as 0).
            if (loaded.Version < MinCompatibleStateVersion || loaded.Version > StateVersion)
            {
                CPH.LogWarn(
                    "Chat stats: saved state has an unknown format, starting with a clean state. " +
                    "Backup of the old state: " + stored);
                loaded = NewState();
            }
        }

        if (loaded.Pending == null)
        {
            loaded.Pending = new Dictionary<string, UserMetrics>();
        }
        if (loaded.PendingMinutes == null)
        {
            loaded.PendingMinutes = new Dictionary<long, int>();
        }
        if (loaded.InFlight == null)
        {
            loaded.InFlight = new List<MetricBatch>();
        }

        foreach (KeyValuePair<string, UserMetrics> entry in loaded.Pending)
        {
            if (!IsTwitchUserId(entry.Key) ||
                !IsValidMetrics(entry.Value))
            {
                CPH.LogError("Chat stats: saved pending statistics are invalid.");
                return false;
            }
        }
        if (loaded.PendingMinutes.Count > MaxMinuteBuckets)
        {
            CPH.LogError("Chat stats: saved per-minute activity is invalid.");
            return false;
        }
        foreach (KeyValuePair<long, int> bucket in loaded.PendingMinutes)
        {
            if (bucket.Key < 0 || !IsValidCount(bucket.Value))
            {
                CPH.LogError("Chat stats: saved per-minute activity is invalid.");
                return false;
            }
        }
        foreach (MetricBatch batch in loaded.InFlight)
        {
            if (batch == null ||
                string.IsNullOrWhiteSpace(batch.EventId) ||
                batch.EventId.Length > 200 ||
                batch.Users == null ||
                batch.Users.Count == 0 ||
                batch.Users.Count > MaxUsersPerStoredBatch)
            {
                CPH.LogError("Chat stats: saved in-flight statistics are invalid.");
                return false;
            }

            if (batch.Minutes == null)
            {
                batch.Minutes = new List<MinuteBucket>();
            }
            if (batch.Minutes.Count > MaxMinuteBuckets)
            {
                CPH.LogError("Chat stats: saved in-flight statistics are invalid.");
                return false;
            }
            foreach (MinuteBucket bucket in batch.Minutes)
            {
                if (bucket == null || !IsValidCount(bucket.Messages))
                {
                    CPH.LogError("Chat stats: saved in-flight statistics are invalid.");
                    return false;
                }
            }

            foreach (UserBatchEntry user in batch.Users)
            {
                if (user == null ||
                    !IsTwitchUserId(user.UserId) ||
                    string.IsNullOrWhiteSpace(user.DisplayName) ||
                    user.DisplayName.Length > 80 ||
                    !IsValidCount(user.MessageCount) ||
                    !IsValidCount(user.WordCount) ||
                    !IsValidCount(user.ProfanityCount) ||
                    !IsValidCount(user.EmoteCount) ||
                    !IsValidCount(user.MentionCount) ||
                    !IsValidCount(user.ReplyCount) ||
                    !IsValidCount(user.CommandCount) ||
                    !IsValidCount(user.LinkCount) ||
                    !IsValidCount(user.QuestionCount) ||
                    !IsValidCount(user.CapsCount))
                {
                    CPH.LogError("Chat stats: saved in-flight statistics are invalid.");
                    return false;
                }
            }
        }

        loaded.Version = StateVersion;
        state = loaded;
        lastStoredState = stored;
        stateLoaded = true;
        return true;
    }

    private void SaveState()
    {
        string serialized = JsonConvert.SerializeObject(state);
        CPH.SetGlobalVar(StateVariable, serialized, true);
        lastStoredState = serialized;
    }

    private bool IsValidMetrics(UserMetrics metrics)
    {
        return metrics != null &&
            !string.IsNullOrWhiteSpace(metrics.DisplayName) &&
            metrics.DisplayName.Length <= 80 &&
            IsValidCount(metrics.MessageCount) &&
            IsValidCount(metrics.WordCount) &&
            IsValidCount(metrics.ProfanityCount) &&
            IsValidCount(metrics.EmoteCount) &&
            IsValidCount(metrics.MentionCount) &&
            IsValidCount(metrics.ReplyCount) &&
            IsValidCount(metrics.CommandCount) &&
            IsValidCount(metrics.LinkCount) &&
            IsValidCount(metrics.QuestionCount) &&
            IsValidCount(metrics.CapsCount);
    }

    private bool IsValidCount(int count)
    {
        return count >= 0 && count <= MaxCount;
    }

    // ------------------------------------------------------------------
    // Helpers
    // ------------------------------------------------------------------

    private bool TryGetArgument(
        Dictionary<string, object> actionArgs,
        string name,
        out string value)
    {
        value = null;
        if (!actionArgs.TryGetValue(name, out object rawValue) || rawValue == null)
        {
            return false;
        }

        value = Convert.ToString(rawValue);
        return !string.IsNullOrWhiteSpace(value);
    }

    private bool IsTwitchUserId(string userId)
    {
        if (string.IsNullOrEmpty(userId) || userId.Length > 32)
        {
            return false;
        }

        foreach (char character in userId)
        {
            if (character < '0' || character > '9')
            {
                return false;
            }
        }

        return true;
    }

    private bool CanAdd(int current, int addition)
    {
        return addition >= 0 && current <= MaxCount - addition;
    }

    private static HttpClient CreateHttpClient()
    {
        return new HttpClient { Timeout = TimeSpan.FromSeconds(10) };
    }

    private sealed class StatsState
    {
        public int Version { get; set; }
        public Dictionary<string, UserMetrics> Pending { get; set; } =
            new Dictionary<string, UserMetrics>();
        // Messages per UTC minute (key = minutes since 1970-01-01) since the last flush.
        public Dictionary<long, int> PendingMinutes { get; set; } =
            new Dictionary<long, int>();
        public List<MetricBatch> InFlight { get; set; } =
            new List<MetricBatch>();
    }

    private sealed class UserMetrics
    {
        public string DisplayName { get; set; }
        public int MessageCount { get; set; }
        public int WordCount { get; set; }
        public int ProfanityCount { get; set; }
        public int EmoteCount { get; set; }
        public int MentionCount { get; set; }
        public int ReplyCount { get; set; }
        public int CommandCount { get; set; }
        public int LinkCount { get; set; }
        public int QuestionCount { get; set; }
        public int CapsCount { get; set; }
        public bool IsSubscriber { get; set; }
        public bool IsVip { get; set; }
        public bool IsModerator { get; set; }
    }

    // One POST = one batch with all users collected since the previous flush.
    private sealed class MetricBatch
    {
        public string EventId { get; set; }
        public DateTime CreatedAt { get; set; }
        public List<MinuteBucket> Minutes { get; set; } =
            new List<MinuteBucket>();
        public List<UserBatchEntry> Users { get; set; } =
            new List<UserBatchEntry>();
    }

    private sealed class MinuteBucket
    {
        public DateTime Minute { get; set; }
        public int Messages { get; set; }
    }

    private sealed class UserBatchEntry
    {
        public string UserId { get; set; }
        public string DisplayName { get; set; }
        public int MessageCount { get; set; }
        public int WordCount { get; set; }
        public int ProfanityCount { get; set; }
        public int EmoteCount { get; set; }
        public int MentionCount { get; set; }
        public int ReplyCount { get; set; }
        public int CommandCount { get; set; }
        public int LinkCount { get; set; }
        public int QuestionCount { get; set; }
        public int CapsCount { get; set; }
        public bool IsSubscriber { get; set; }
        public bool IsVip { get; set; }
        public bool IsModerator { get; set; }
    }
}