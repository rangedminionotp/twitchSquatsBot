// Per-user installation. No elevation, network, credentials, startup or camera access.
using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Windows.Forms;

static class Setup {
    const string Title = "Exerfries Windows Counter";

    [STAThread]
    static int Main(string[] args) {
        bool quiet = args.Length == 1 && args[0] == "--quiet";
        bool verify = args.Length == 1 && args[0] == "--verify";
        if (args.Length != 0 && !quiet && !verify) return 2;
        string folder = verify
            ? Path.Combine(Path.GetTempPath(), "Exerfries-" + Guid.NewGuid().ToString("N"))
            : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                           "Programs", "Exerfries");
        string target = Path.Combine(folder, "ExerfriesCounter.exe");
        string pending = Path.Combine(folder, "Counter-" + Guid.NewGuid().ToString("N") + ".exe");
        try {
            if (!quiet && !verify && MessageBox.Show(
                "Install or update Exerfries for this Windows user?\n\n" +
                "Your pairing and camera selection will stay on this PC. Setup adds a Start menu " +
                "shortcut and leaves live sync and startup settings unchanged.",
                Title, MessageBoxButtons.OKCancel) != DialogResult.OK) return 0;
            Directory.CreateDirectory(folder);
            using (var source = Assembly.GetExecutingAssembly().GetManifestResourceStream("Counter"))
            using (var output = new FileStream(pending, FileMode.CreateNew, FileAccess.Write))
                source.CopyTo(output);
            using (var test = Process.Start(new ProcessStartInfo(pending, "--self-test") {
                UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = folder
            })) {
                if (!test.WaitForExit(60000) || test.ExitCode != 0)
                    throw new InvalidOperationException("Offline self-test failed. The previous version was kept.");
            }
            if (verify) return 0;
            if (File.Exists(target)) File.Replace(pending, target, null);
            else File.Move(pending, target);
            string path = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), Title + ".lnk");
            dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
            dynamic link = shell.CreateShortcut(path);
            link.TargetPath = target;
            link.WorkingDirectory = folder;
            link.Arguments = "";
            link.Description = Title;
            link.IconLocation = target + ",0";
            link.Save();
            if (!quiet)
                MessageBox.Show("Installed. Open " + Title + " from Start to try Test mode.", Title);
            return 0;
        } catch (Exception e) {
            if (!quiet && !verify) MessageBox.Show(e.Message, Title, MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        } finally {
            if (File.Exists(pending)) File.Delete(pending);
            if (verify && Directory.Exists(folder)) Directory.Delete(folder);
        }
    }
}
