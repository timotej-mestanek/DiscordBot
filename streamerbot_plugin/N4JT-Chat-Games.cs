using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text;

// Chat mini-games for Streamer.bot: the first viewer with the correct answer wins.
//
// SETUP
//   1) Create ONE action with an "Execute C# Code" sub-action containing this script.
//   2) Give the action TWO triggers:
//        - Twitch > Chat Message                      (checks answers)
//        - Core > Timer (e.g. every 10 seconds)       (starts games / handles timeouts)
//   3) Optionally set persistent global variables (they are created with defaults on first run):
//        gamesEnabled        true / false           (default true)
//        gamesTime           minutes between games  (default 5, decimals allowed, e.g. 0.5)
//        gamesAnswerSeconds  time to answer         (default 30)
//        gamesWinAction      name of an action to run when someone wins (optional)
//
// WINNER (set on every win, non-persistent global variables + action arguments)
//   gamesWinnerId      Twitch user ID of the winner  <-- use this
//   gamesWinnerName    display name
//   gamesWinnerLogin   login name
//   gamesWinnerGame    game type (math, scramble, ...)
//   gamesWinnerAnswer  the correct answer
//   gamesWinnerTimeMs  how fast they answered, in milliseconds
//   gamesLastResult    "won" or "timeout" (last finished game)
//
// MANUAL START: run this same action with an argument gamesForce = true.
//
// LIVE-ONLY: new games start only while OBS is streaming (CPH.ObsIsStreaming).
// A running game is always finished, and the countdown to the next one restarts
// while you are offline, so the first game comes gamesTime minutes after going live.
public class CPHInline
{
    private const string EnabledVariable = "gamesEnabled";
    private const string TimeVariable = "gamesTime";
    private const string AnswerSecondsVariable = "gamesAnswerSeconds";
    private const string WinActionVariable = "gamesWinAction";
    private const double DefaultTimeMinutes = 5;
    private const int DefaultAnswerSeconds = 30;
    private const int GameTypeCount = 6;

    // OBS connection index (0 = the default connection in Streamer.bot).
    private const int ObsConnection = 0;

    // What to do when OBS is not connected or cannot be asked: true = games still run.
    private const bool RunWhenLiveStatusUnknown = true;

    private static bool liveStatusWarned;

    private static readonly object GameLock = new object();
    private static readonly Random Rng = new Random(); // only used inside GameLock
    private static Game current;
    private static DateTime nextGameAt = DateTime.MinValue; // MinValue = not scheduled yet
    private static int lastGameType = -1;
    private static bool defaultsEnsured;

    private static readonly string[] Words =
    {
        "počítač", "klávesnica", "zmrzlina", "autobus", "čokoláda", "slnečnica",
        "mačka", "kamarát", "internet", "jahoda", "obrazovka", "mikrofón",
        "slúchadlá", "kalkulačka", "hviezda", "bicykel", "ponožka", "notebook",
        "streamer", "kolotoč", "lietadlo", "paradajka", "futbal", "záhrada"
    };

    private static readonly TriviaQuestion[] Trivia =
    {
        new TriviaQuestion("Hlavné mesto Slovenska?", "bratislava"),
        new TriviaQuestion("Hlavné mesto Česka?", "praha"),
        new TriviaQuestion("Hlavné mesto Francúzska?", "paris", "pariz"),
        new TriviaQuestion("Hlavné mesto Talianska?", "rim"),
        new TriviaQuestion("Hlavné mesto Nemecka?", "berlin"),
        new TriviaQuestion("Najvyššie pohorie na Slovensku?", "tatry", "vysoke tatry"),
        new TriviaQuestion("Najdlhšia rieka na Slovensku?", "vah"),
        new TriviaQuestion("Najbližšia planéta k Slnku?", "merkur"),
        new TriviaQuestion("Najväčšia planéta slnečnej sústavy?", "jupiter"),
        new TriviaQuestion("Najväčší oceán na Zemi?", "tichy", "tichy ocean", "pacificky", "pacificky ocean"),
        new TriviaQuestion("Chemická značka vody?", "h2o"),
        new TriviaQuestion("Koľko dní má priestupný rok?", "366"),
        new TriviaQuestion("Koľko strán má šesťuholník?", "6", "sest"),
        new TriviaQuestion("Autor Rómea a Júlie?", "shakespeare", "william shakespeare"),
        new TriviaQuestion("Aká farba vznikne zmiešaním modrej a žltej?", "zelena"),
        new TriviaQuestion("Najviac zastúpený plyn v zemskej atmosfére?", "dusik"),
        new TriviaQuestion("Koľko hráčov má jeden futbalový tím na ihrisku?", "11", "jedenast"),
        new TriviaQuestion("Ako sa volá najvyšší vrch sveta?", "everest", "mount everest")
    };

    public bool Execute()
    {
        string userId;
        string message;
        bool hasUser = TryGetArgument("userId", out userId);
        bool hasMessage =
            TryGetArgument("message", out message) ||
            TryGetArgument("messageStripped", out message);

        // Chat message trigger -> check the answer. Anything else (timer) -> tick.
        if (hasUser && hasMessage)
        {
            return HandleChat(userId, message);
        }

        return HandleTick();
    }

    // ------------------------------------------------------------------
    // Timer tick: start a game when it's time, announce timeouts
    // ------------------------------------------------------------------

    private bool HandleTick()
    {
        EnsureDefaults();

        DateTime now = DateTime.UtcNow;
        bool enabled = ReadEnabled() && IsStreamLive();
        double minutes = Math.Max(0.1, ReadDouble(TimeVariable, DefaultTimeMinutes));
        int answerSeconds = Math.Max(5, (int)ReadDouble(AnswerSecondsVariable, DefaultAnswerSeconds));
        bool force = TryGetArgument("gamesForce", out string forceValue) &&
            string.Equals(forceValue.Trim(), "true", StringComparison.OrdinalIgnoreCase);

        string announcement = null;

        lock (GameLock)
        {
            if (current != null)
            {
                if (now < current.Deadline)
                {
                    return true; // game still running
                }

                announcement =
                    "⌛ Čas vypršal, nikto neodpovedal správne. Správna odpoveď: " +
                    current.DisplayAnswer;
                CPH.SetGlobalVar("gamesLastResult", "timeout", false);
                current = null;
                nextGameAt = now.AddMinutes(minutes);
            }
            else
            {
                if (!enabled && !force)
                {
                    // Keep the schedule fresh so re-enabling waits a full interval.
                    nextGameAt = now.AddMinutes(minutes);
                    return true;
                }

                if (nextGameAt == DateTime.MinValue)
                {
                    nextGameAt = now.AddMinutes(minutes);
                }
                else if (nextGameAt > now.AddMinutes(minutes))
                {
                    // gamesTime was lowered, apply it right away.
                    nextGameAt = now.AddMinutes(minutes);
                }

                if (!force && now < nextGameAt)
                {
                    return true;
                }

                current = CreateGame(now, answerSeconds);
                announcement = current.Announcement;
            }
        }

        CPH.SendMessage(announcement, true);
        return true;
    }

    // ------------------------------------------------------------------
    // Chat message: is it the correct answer?
    // ------------------------------------------------------------------

    private bool HandleChat(string userId, string message)
    {
        string attempt = NormalizeAnswer(message);
        if (attempt.Length == 0)
        {
            return true;
        }

        Game won;
        double elapsedMs;

        lock (GameLock)
        {
            if (current == null)
            {
                return true;
            }

            DateTime now = DateTime.UtcNow;
            if (now >= current.Deadline)
            {
                return true; // too late, the timer tick announces the timeout
            }

            if (!current.Accepted.Contains(attempt))
            {
                return true;
            }

            // First correct answer wins; clearing `current` inside the lock
            // guarantees that nobody else can win the same game.
            won = current;
            current = null;
            elapsedMs = (now - won.StartedAt).TotalMilliseconds;

            double minutes = Math.Max(0.1, ReadDouble(TimeVariable, DefaultTimeMinutes));
            nextGameAt = now.AddMinutes(minutes);
        }

        string displayName;
        if (!TryGetArgument("user", out displayName) &&
            !TryGetArgument("displayName", out displayName) &&
            !TryGetArgument("userName", out displayName))
        {
            displayName = userId;
        }

        string login;
        if (!TryGetArgument("userName", out login))
        {
            login = displayName;
        }

        string timeText = (elapsedMs / 1000.0).ToString("0.0", CultureInfo.InvariantCulture);

        CPH.SetGlobalVar("gamesWinnerId", userId, false);
        CPH.SetGlobalVar("gamesWinnerName", displayName, false);
        CPH.SetGlobalVar("gamesWinnerLogin", login, false);
        CPH.SetGlobalVar("gamesWinnerGame", won.Type, false);
        CPH.SetGlobalVar("gamesWinnerAnswer", won.DisplayAnswer, false);
        CPH.SetGlobalVar("gamesWinnerTimeMs", ((long)elapsedMs).ToString(CultureInfo.InvariantCulture), false);
        CPH.SetGlobalVar("gamesLastResult", "won", false);

        CPH.SetArgument("gamesWinnerId", userId);
        CPH.SetArgument("gamesWinnerName", displayName);
        CPH.SetArgument("gamesWinnerLogin", login);
        CPH.SetArgument("gamesWinnerGame", won.Type);
        CPH.SetArgument("gamesWinnerAnswer", won.DisplayAnswer);
        CPH.SetArgument("gamesWinnerTimeMs", ((long)elapsedMs).ToString(CultureInfo.InvariantCulture));

        CPH.SendMessage(
            "🏆 @" + displayName + " vyhráva! Správna odpoveď: " + won.DisplayAnswer +
            " (" + timeText + " s)",
            true);

        string winAction = ReadString(WinActionVariable);
        if (!string.IsNullOrWhiteSpace(winAction))
        {
            CPH.RunAction(winAction.Trim(), true);
        }

        return true;
    }

    // ------------------------------------------------------------------
    // Game generation (call only inside GameLock because of Rng)
    // ------------------------------------------------------------------

    private Game CreateGame(DateTime now, int answerSeconds)
    {
        int type;
        do
        {
            type = Rng.Next(GameTypeCount);
        }
        while (type == lastGameType && GameTypeCount > 1);
        lastGameType = type;

        Game game;
        switch (type)
        {
            case 0: game = MathGame(); break;
            case 1: game = ScrambleGame(); break;
            case 2: game = ReverseGame(); break;
            case 3: game = SequenceGame(); break;
            case 4: game = CodeGame(); break;
            default: game = TriviaGame(); break;
        }

        game.StartedAt = now;
        game.Deadline = now.AddSeconds(answerSeconds);
        game.Announcement =
            "🎮 " + game.Title + " " + game.Prompt +
            " (máš " + answerSeconds.ToString(CultureInfo.InvariantCulture) + " s)";
        return game;
    }

    private Game MathGame()
    {
        int a, b, c, result;
        string expression;
        switch (Rng.Next(4))
        {
            case 0:
                a = Rng.Next(11, 100);
                b = Rng.Next(11, 100);
                expression = a + " + " + b;
                result = a + b;
                break;
            case 1:
                a = Rng.Next(30, 150);
                b = Rng.Next(11, a);
                expression = a + " - " + b;
                result = a - b;
                break;
            case 2:
                a = Rng.Next(4, 21);
                b = Rng.Next(3, 13);
                expression = a + " × " + b;
                result = a * b;
                break;
            default:
                a = Rng.Next(10, 60);
                b = Rng.Next(2, 10);
                c = Rng.Next(2, 10);
                expression = a + " + " + b + " × " + c;
                result = a + b * c;
                break;
        }

        string answer = result.ToString(CultureInfo.InvariantCulture);
        var game = NewGame("math", "RÝCHLE POČÍTANIE!", "Koľko je " + expression + " ?", answer);
        game.Accepted.Add(answer);
        return game;
    }

    private Game ScrambleGame()
    {
        string word = Words[Rng.Next(Words.Length)];
        char[] letters = word.ToCharArray();
        string scrambled = word;
        for (int attempt = 0; attempt < 20 && scrambled == word; attempt++)
        {
            for (int i = letters.Length - 1; i > 0; i--)
            {
                int j = Rng.Next(i + 1);
                char tmp = letters[i];
                letters[i] = letters[j];
                letters[j] = tmp;
            }
            scrambled = new string(letters);
        }

        string spaced = string.Join(" ", scrambled.ToUpperInvariant().ToCharArray());
        var game = NewGame("scramble", "PREHADZANÉ PÍSMENÁ!", "Aké slovo vznikne z: " + spaced + " ?", word);
        game.Accepted.Add(NormalizeAnswer(word));
        return game;
    }

    private Game ReverseGame()
    {
        string word = Words[Rng.Next(Words.Length)];
        char[] reversed = word.ToCharArray();
        Array.Reverse(reversed);
        string reversedWord = new string(reversed);

        var game = NewGame("reverse", "ODZADU!", "Napíš slovo „" + word + "“ odzadu!", reversedWord);
        game.Accepted.Add(NormalizeAnswer(reversedWord));
        return game;
    }

    private Game SequenceGame()
    {
        var terms = new List<long>();
        long answer;
        if (Rng.Next(2) == 0)
        {
            int start = Rng.Next(1, 20);
            int step = Rng.Next(2, 10);
            for (int i = 0; i < 5; i++)
            {
                terms.Add(start + (long)step * i);
            }
            answer = start + (long)step * 5;
        }
        else
        {
            int start = Rng.Next(1, 5);
            int ratio = Rng.Next(2, 4);
            long value = start;
            for (int i = 0; i < 5; i++)
            {
                terms.Add(value);
                value *= ratio;
            }
            answer = value;
        }

        var shown = new List<string>();
        foreach (long term in terms)
        {
            shown.Add(term.ToString(CultureInfo.InvariantCulture));
        }

        string answerText = answer.ToString(CultureInfo.InvariantCulture);
        var game = NewGame(
            "sequence",
            "ČÍSELNÝ RAD!",
            "Aké číslo patrí na miesto otáznika: " + string.Join(", ", shown) + ", ?",
            answerText);
        game.Accepted.Add(answerText);
        return game;
    }

    private Game CodeGame()
    {
        const string alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        var code = new StringBuilder();
        for (int i = 0; i < 6; i++)
        {
            code.Append(alphabet[Rng.Next(alphabet.Length)]);
        }

        string text = code.ToString();
        var game = NewGame("code", "RÝCHLE PÍSANIE!", "Kto prvý napíše tento kód: " + text, text);
        game.Accepted.Add(NormalizeAnswer(text));
        return game;
    }

    private Game TriviaGame()
    {
        TriviaQuestion question = Trivia[Rng.Next(Trivia.Length)];
        var game = NewGame("trivia", "KVÍZ!", question.Question, question.Answers[0]);
        foreach (string answer in question.Answers)
        {
            game.Accepted.Add(NormalizeAnswer(answer));
        }
        return game;
    }

    private Game NewGame(string type, string title, string prompt, string displayAnswer)
    {
        return new Game
        {
            Type = type,
            Title = title,
            Prompt = prompt,
            DisplayAnswer = displayAnswer
        };
    }

    // ------------------------------------------------------------------
    // Helpers
    // ------------------------------------------------------------------

    private void EnsureDefaults()
    {
        if (defaultsEnsured)
        {
            return;
        }

        SetDefault(EnabledVariable, "true");
        SetDefault(TimeVariable, DefaultTimeMinutes.ToString(CultureInfo.InvariantCulture));
        SetDefault(AnswerSecondsVariable, DefaultAnswerSeconds.ToString(CultureInfo.InvariantCulture));
        defaultsEnsured = true;
    }

    private void SetDefault(string name, string value)
    {
        if (CPH.GetGlobalVar<object>(name, true) == null)
        {
            CPH.SetGlobalVar(name, value, true);
        }
    }

    private string ReadString(string name)
    {
        object raw = CPH.GetGlobalVar<object>(name, true);
        return raw == null ? null : Convert.ToString(raw, CultureInfo.InvariantCulture);
    }

    private double ReadDouble(string name, double fallback)
    {
        string text = ReadString(name);
        if (string.IsNullOrWhiteSpace(text))
        {
            return fallback;
        }

        double value;
        if (double.TryParse(
            text.Trim().Replace(',', '.'),
            NumberStyles.Float,
            CultureInfo.InvariantCulture,
            out value))
        {
            return value;
        }

        return fallback;
    }

    private bool ReadEnabled()
    {
        string text = ReadString(EnabledVariable);
        if (string.IsNullOrWhiteSpace(text))
        {
            return true;
        }

        string value = text.Trim().ToLowerInvariant();
        return value != "false" && value != "0" && value != "no" && value != "off";
    }

    // True while OBS is streaming.
    private bool IsStreamLive()
    {
        try
        {
            if (!CPH.ObsIsConnected(ObsConnection))
            {
                WarnLiveUnknown("OBS is not connected in Streamer.bot");
                return RunWhenLiveStatusUnknown;
            }

            liveStatusWarned = false;
            return CPH.ObsIsStreaming(ObsConnection);
        }
        catch (Exception ex)
        {
            WarnLiveUnknown("could not ask OBS: " + ex.Message);
            return RunWhenLiveStatusUnknown;
        }
    }

    private void WarnLiveUnknown(string reason)
    {
        if (!liveStatusWarned)
        {
            liveStatusWarned = true;
            CPH.LogWarn(
                "Chat games: cannot tell if the stream is live (" + reason + "). " +
                "Games " + (RunWhenLiveStatusUnknown ? "still run." : "are paused."));
        }
    }

    // Lowercase, no diacritics, collapsed whitespace, trailing punctuation removed.
    private string NormalizeAnswer(string value)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return string.Empty;
        }

        string decomposed = value.Normalize(NormalizationForm.FormD);
        var builder = new StringBuilder(decomposed.Length);
        bool previousSpace = false;
        foreach (char character in decomposed)
        {
            if (CharUnicodeInfo.GetUnicodeCategory(character) == UnicodeCategory.NonSpacingMark)
            {
                continue;
            }

            if (char.IsWhiteSpace(character))
            {
                if (!previousSpace && builder.Length > 0)
                {
                    builder.Append(' ');
                }
                previousSpace = true;
                continue;
            }

            previousSpace = false;
            builder.Append(char.ToLowerInvariant(character));
        }

        return builder.ToString().Trim().TrimEnd('.', '!', '?', ',', ';', ':', ' ');
    }

    private bool TryGetArgument(string name, out string value)
    {
        value = null;
        if (!args.TryGetValue(name, out object rawValue) || rawValue == null)
        {
            return false;
        }

        value = Convert.ToString(rawValue, CultureInfo.InvariantCulture);
        return !string.IsNullOrWhiteSpace(value);
    }

    // Minimal set of strings on top of Dictionary. HashSet<T> lives in System.Core.dll,
    // which scripts may not reference; Dictionary is always available.
    private sealed class StringSet
    {
        private readonly Dictionary<string, bool> items;

        public StringSet(StringComparer comparer)
        {
            items = new Dictionary<string, bool>(comparer);
        }

        public bool Add(string value)
        {
            if (items.ContainsKey(value))
            {
                return false;
            }

            items[value] = true;
            return true;
        }

        public bool Contains(string value)
        {
            return items.ContainsKey(value);
        }
    }

    private sealed class Game
    {
        public string Type;
        public string Title;
        public string Prompt;
        public string Announcement;
        public string DisplayAnswer;
        public DateTime StartedAt;
        public DateTime Deadline;
        public StringSet Accepted = new StringSet(StringComparer.Ordinal);
    }

    private sealed class TriviaQuestion
    {
        public readonly string Question;
        public readonly string[] Answers;

        public TriviaQuestion(string question, params string[] answers)
        {
            Question = question;
            Answers = answers;
        }
    }
}