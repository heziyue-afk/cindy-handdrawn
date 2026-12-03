using System;using System.IO;using System.Diagnostics;using System.Text;using System.Reflection;using System.Runtime.InteropServices;using System.Windows.Forms;
using System.Web.Script.Serialization;using System.Collections.Generic;
[assembly:AssemblyTitle("Cindy 手绘版")][assembly:AssemblyProduct("Cindy 手绘版")][assembly:AssemblyFileVersion("0.1.157.0")][assembly:AssemblyVersion("0.1.157.0")]
class Peach {
 [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
 [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h,int n);
 [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
 static string Q(string s){return "\"" + s + "\"";}
 static bool FocusProfile(string receipt,string executable) {
   try {
     var state = new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(File.ReadAllText(receipt));
     if ((string)state["profile"] != "Cindy-dev2-peach-pencil") return false;
     using (var existing = Process.GetProcessById(Convert.ToInt32(state["pid"]))) {
       var window = existing.MainWindowHandle;
       if (window == IntPtr.Zero || !String.Equals(existing.MainModule.FileName,executable,StringComparison.OrdinalIgnoreCase)) return false;
       if (IsIconic(window)) ShowWindow(window,9);
       SetForegroundWindow(window);
       return true;
     }
   } catch { return false; }
 }
 [STAThread]static int Main(string[] args){try{
 var dir=AppDomain.CurrentDomain.BaseDirectory;
 var baseDir=File.ReadAllText(Path.Combine(dir,"source.txt"),Encoding.UTF8).Trim();
 var versionFile=Path.Combine(dir,"version.txt");
 var repo=File.ReadAllText(Path.Combine(dir,"ready.txt"),Encoding.UTF8).Trim();
 var desktop=Path.Combine(repo,"apps","desktop");var app=Path.Combine(desktop,".peach-native","launch");
 var syncLaunch=Path.Combine(desktop,".peach-native","launch-account-sync");
 if(File.Exists(Path.Combine(syncLaunch,"boot.cjs"))) app=syncLaunch;
 var bin=Path.Combine(repo,"node_modules","electron","dist","electron.exe");
 var html=Path.Combine(desktop,".peach-native","renderer","main_window","index.html");
 if(!File.Exists(bin)||!File.Exists(html)||!File.Exists(Path.Combine(app,"boot.cjs")))throw new IOException("手绘版程序文件不完整。");
 var appData=Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
 var shared=!Array.Exists(args, arg => arg=="--independent") && Directory.Exists(Path.Combine(appData,"Cindy"));
 var receipt=Path.Combine(dir,shared ? "shared-ready.json" : "last-ready.json");
 if (FocusProfile(receipt,bin)) return 0;
 if (FocusProfile(Path.Combine(dir,shared ? "last-ready.json" : "shared-ready.json"),bin)) {
   MessageBox.Show("请先完全退出当前的手绘版窗口，再切换资料入口。","Cindy 手绘版",MessageBoxButtons.OK,MessageBoxIcon.Information);
   return 0;
 }
 var pi=new ProcessStartInfo(bin,Q(app)+" --isolated=peach-pencil");pi.WorkingDirectory=desktop;pi.UseShellExecute=false;pi.CreateNoWindow=true;
 var env=pi.EnvironmentVariables;
 env.Remove("CINDY_HANDDRAWN_VIEW_DATA_DIR");
 env.Remove("XDT_DEVICE_ID_OVERRIDE");
 env["CINDY_HANDDRAWN_PROFILE_MODE"]=shared ? "shared" : "independent";
 env["XDT_ISOLATED"]="1";
 env["XDT_ISOLATED_NAME"]="peach-pencil";
 env["XDT_USER_DATA_DIR"]=Path.Combine(appData,"Cindy-dev2-peach-pencil");
 pi.EnvironmentVariables["XDT_DESKTOP_DEV_MODE"]="remote";pi.EnvironmentVariables["XDT_ENDPOINT_MANIFEST_FILE"]=Path.Combine(repo,"config","endpoint.json");
 pi.EnvironmentVariables["VITE_CINDY_AUTH_REGION"]="cn";pi.EnvironmentVariables["CINDY_AUTH_REGION"]="cn";
 pi.EnvironmentVariables["CINDY_HANDDRAWN_ICON"]=Path.Combine(dir,"peach.ico");pi.EnvironmentVariables["CINDY_HANDDRAWN_RECEIPT"]=receipt;
 Process.Start(pi);
 try{var official=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"Cindy","Cindy.exe");
 Version next,active;
 if(File.Exists(official)&&File.Exists(versionFile)&&Version.TryParse(FileVersionInfo.GetVersionInfo(official).ProductVersion,out next)&&Version.TryParse(File.ReadAllText(versionFile).Trim(),out active)&&next>active){
 var job=Path.Combine(baseDir,"windows-handdrawn","update-ready.ps1"); if(File.Exists(job)){var u=new ProcessStartInfo(Path.Combine(Environment.SystemDirectory,"WindowsPowerShell","v1.0","powershell.exe"),"-NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -WindowStyle Hidden -File "+Q(job));u.UseShellExecute=false;u.CreateNoWindow=true;u.WindowStyle=ProcessWindowStyle.Hidden;Process.Start(u);}
 }}catch{}
 return 0;}catch(Exception e){MessageBox.Show(e.Message,"Cindy 手绘版",MessageBoxButtons.OK,MessageBoxIcon.Error);return 1;}}
}
