// Runs inside the MSIX identity. The startup extension invokes this with no args.
using System;
using System.Diagnostics;
using System.IO;
using Windows.ApplicationModel;

static class PackageHelper {
    static int Main(string[] args) {
        try {
            if (args.Length == 0) {
                Process.Start(new ProcessStartInfo(
                    Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "ExerfriesCounter.exe"),
                    "--login") { UseShellExecute = false });
                return 0;
            }
            if (args.Length != 1) return 2;
            if (args[0] == "update") {
                var package = Package.Current;
                Console.WriteLine(package.GetAppInstallerInfo() == null ? "NoFeed" :
                    package.CheckUpdateAvailabilityAsync().AsTask().GetAwaiter().GetResult().Availability.ToString());
                return 0;
            }
            var task = StartupTask.GetAsync("ExerfriesSignIn").AsTask().GetAwaiter().GetResult();
            switch (args[0]) {
                case "enable": task.RequestEnableAsync().AsTask().GetAwaiter().GetResult(); break;
                case "disable": task.Disable(); break;
                case "state": break;
                default: return 2;
            }
            Console.WriteLine(task.State);
            return 0;
        } catch (Exception) { return 1; }
    }
}
