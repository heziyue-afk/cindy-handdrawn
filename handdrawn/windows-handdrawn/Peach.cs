using System;using System.IO;using System.Diagnostics;using System.Text;using System.Reflection;using System.Runtime.InteropServices;using System.Windows.Forms;
[assembly:AssemblyTitle("Cindy 手绘版")][assembly:AssemblyProduct("Cindy 手绘版")][assembly:AssemblyFileVersion("0.1.155.0")][assembly:AssemblyVersion("0.1.155.0")]
class Peach {
 [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
 [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h,int n);
 [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
 static string Q(string s){return "\"" + s + "\"";}
 [STAThread]static int Main(string[] args){try{
 var dir=AppDomain.CurrentDomain.BaseDirectory;
 var baseDir=File.ReadAllText(Path.Combine(dir,"source.txt"),Encoding.UTF8).Trim();
 var versionFile=Path.Combine(dir,"version.txt");
 var repo=File.ReadAllText(Path.Combine(dir,"ready.txt"),Encoding.UTF8).Trim();
 var desktop=Path.Combine(repo,"apps","desktop");var app=Path.Combine(desktop,".peach-native","launch");
 var bin=Path.Combine(repo,"node_modules","electron","dist","electron.exe");
 var html=Path.Combine(desktop,".peach-native","renderer","main_window","index.html");
 if(!File.Exists(bin)||!File.Exists(html)||!File.Exists(Path.Combine(app,"boot.cjs")))throw new IOException("手绘版程序文件不完整。");
 foreach(var other in Process.GetProcessesByName("electron")){try{var h=other.MainWindowHandle;if(h!=IntPtr.Zero && other.MainWindowTitle=="Cindy 手绘版" && String.Equals(other.MainModule.FileName,bin,StringComparison.OrdinalIgnoreCase)){if(IsIconic(h))ShowWindow(h,9);SetForegroundWindow(h);return 0;}}catch{}finally{other.Dispose();}}
 var pi=new ProcessStartInfo(bin,Q(app)+" --isolated=peach-pencil");pi.WorkingDirectory=desktop;pi.UseShellExecute=false;pi.CreateNoWindow=true;
 pi.EnvironmentVariables["XDT_ISOLATED"]="1";pi.EnvironmentVariables["XDT_ISOLATED_NAME"]="peach-pencil";
 pi.EnvironmentVariables["XDT_USER_DATA_DIR"]=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),"Cindy-dev2-peach-pencil");
 pi.EnvironmentVariables["XDT_DESKTOP_DEV_MODE"]="remote";pi.EnvironmentVariables["XDT_ENDPOINT_MANIFEST_FILE"]=Path.Combine(repo,"config","endpoint.json");
 pi.EnvironmentVariables["VITE_CINDY_AUTH_REGION"]="cn";pi.EnvironmentVariables["CINDY_AUTH_REGION"]="cn";
 pi.EnvironmentVariables["CINDY_HANDDRAWN_ICON"]=Path.Combine(dir,"peach.ico");pi.EnvironmentVariables["CINDY_HANDDRAWN_RECEIPT"]=Path.Combine(dir,"last-ready.json");
 Process.Start(pi);
 try{var official=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"Cindy","Cindy.exe");
 Version next,active;
 if(File.Exists(official)&&File.Exists(versionFile)&&Version.TryParse(FileVersionInfo.GetVersionInfo(official).ProductVersion,out next)&&Version.TryParse(File.ReadAllText(versionFile).Trim(),out active)&&next>active){
 var job=Path.Combine(baseDir,"windows-handdrawn","update-ready.ps1"); if(File.Exists(job)){var u=new ProcessStartInfo(Path.Combine(Environment.SystemDirectory,"WindowsPowerShell","v1.0","powershell.exe"),"-NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -WindowStyle Hidden -File "+Q(job));u.UseShellExecute=false;u.CreateNoWindow=true;u.WindowStyle=ProcessWindowStyle.Hidden;Process.Start(u);}
 }}catch{}
 return 0;}catch(Exception e){MessageBox.Show(e.Message,"Cindy 手绘版",MessageBoxButtons.OK,MessageBoxIcon.Error);return 1;}}
}
