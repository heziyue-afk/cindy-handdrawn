using System;using System.IO;using System.Diagnostics;using System.Text;using System.Reflection;using System.Runtime.InteropServices;using System.Windows.Forms;using System.Web.Script.Serialization;using System.Collections.Generic;using Microsoft.Win32;
[assembly:AssemblyTitle("Cindy 手绘版")][assembly:AssemblyProduct("Cindy 手绘版")][assembly:AssemblyFileVersion("0.1.157.0")]
class Launcher {
 [DllImport("user32.dll")]static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll")]static extern bool IsIconic(IntPtr h);
 [DllImport("user32.dll")]static extern bool ShowWindow(IntPtr h,int n);
 static readonly JavaScriptSerializer JS=new JavaScriptSerializer();
 static Dictionary<string,object> Read(string f){return JS.Deserialize<Dictionary<string,object>>(File.ReadAllText(f));}
 static string Bound(string root,string rel){var r=Path.GetFullPath(root).TrimEnd('\\')+"\\";var p=Path.GetFullPath(Path.Combine(r,rel));if(!p.StartsWith(r,StringComparison.OrdinalIgnoreCase))throw new IOException("无效的安装路径。");return p;}
 static string Q(string s){return "\""+s+"\"";}
 static bool Focus(string root,string receipt){try{var rec=Read(receipt);using(var p=Process.GetProcessById(Convert.ToInt32(rec["pid"]))){if(!p.MainModule.FileName.StartsWith(Path.GetFullPath(root).TrimEnd('\\')+"\\",StringComparison.OrdinalIgnoreCase) ||p.MainWindowHandle==IntPtr.Zero)return false;if(IsIconic(p.MainWindowHandle))ShowWindow(p.MainWindowHandle,9);SetForegroundWindow(p.MainWindowHandle);return true;}}catch{return false;}}
 [STAThread]static int Main(string[] args){var root=AppDomain.CurrentDomain.BaseDirectory;try{
 var edition=File.ReadAllText(Path.Combine(root,"edition.txt")).Trim();
 if(!System.Text.RegularExpressions.Regex.IsMatch(edition,"^h[0-9a-f]{12}$"))throw new IOException("无效的程序版本。");
 var bas=Bound(root,"editions/"+edition+"/base");
 if(args.Length>0&&args[0]=="--update-status"){var f=Path.Combine(root,"update-status.json");MessageBox.Show(File.Exists(f)?File.ReadAllText(f):"启动后在后台检查 Cindy 官方更新。","手绘版更新状态");return 0;}
 var active=Read(Path.Combine(root,"active.json"));var repo=Bound(root,(string)active["repo"]);var d=Path.Combine(repo,"apps","desktop");var boot=Path.Combine(d,".peach-native","launch");
 var appData=Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
 var shared=!Array.Exists(args,arg=>arg=="--independent") && File.Exists(Path.Combine(boot,"handdrawn-account-sync.ready")) && Directory.Exists(Path.Combine(appData,"Cindy"));
 var receipt=Path.Combine(root,shared ? "shared-ready.json" : "ready.json");
 if(Focus(root,receipt))return 0;
 if(Focus(root,Path.Combine(root,shared ? "ready.json" : "shared-ready.json"))) {
   MessageBox.Show("请先完全退出当前的手绘版窗口，再切换资料入口。","Cindy 手绘版",MessageBoxButtons.OK,MessageBoxIcon.Information);
   return 0;
 }
 var pi=new ProcessStartInfo(Path.Combine(repo,"node_modules","electron","dist","electron.exe"),Q(boot)+" --isolated=peach-pencil");pi.UseShellExecute=false;pi.CreateNoWindow=true;pi.WorkingDirectory=d;
 var env=pi.EnvironmentVariables;env["PEACH_ROOT"]=root;env["PEACH_BASE"]=bas;env["PEACH_RECEIPT"]=receipt;env.Remove("PEACH_SMOKE");
 env.Remove("CINDY_HANDDRAWN_VIEW_DATA_DIR");
 env.Remove("XDT_DEVICE_ID_OVERRIDE");
 env["CINDY_HANDDRAWN_PROFILE_MODE"]=shared ? "shared" : "independent";
 env["XDT_DESKTOP_DEV_MODE"]="remote";
 env["XDT_ISOLATED"]="1";
 env["XDT_ISOLATED_NAME"]="peach-pencil";
 env["XDT_USER_DATA_DIR"]=Path.Combine(appData,"Cindy-dev2-peach-pencil");
 env["CINDY_AUTH_REGION"]="cn";env["VITE_CINDY_AUTH_REGION"]="cn";env["XDT_ENDPOINT_MANIFEST_FILE"]=Path.Combine(repo,"config","endpoint.json");env["CINDY_HANDDRAWN_ICON"]=Path.Combine(bas,"peach.ico");Process.Start(pi);return 0;
 }catch(Exception e){MessageBox.Show(e.Message,"Cindy 手绘版",MessageBoxButtons.OK,MessageBoxIcon.Error);return 1;}}
}
