using System;using System.IO;using System.Reflection;using System.Diagnostics;using System.Security.Cryptography;using System.Text;using System.Threading;using System.Threading.Tasks;using System.Windows.Forms;using System.Drawing;using System.Web.Script.Serialization;
[assembly:AssemblyTitle("Cindy 手绘版安装程序")][assembly:AssemblyProduct("Cindy 手绘版")][assembly:AssemblyFileVersion("0.1.157.0")]
class Setup {
 const string Digest="@@DIGEST@@";static readonly string Edition="h"+Digest.Substring(0,12);
 static string Q(string s){return "\""+s+"\"";}static string Hash(Stream s){using(var h=SHA256.Create())return BitConverter.ToString(h.ComputeHash(s)).Replace("-","").ToLowerInvariant();}
 static void Resource(string n,string dest){using(var a=Assembly.GetExecutingAssembly().GetManifestResourceStream(n))using(var f=new FileStream(dest,FileMode.CreateNew,FileAccess.Write,FileShare.None)){a.CopyTo(f);}}
 static void Atomic(string f,string v,bool onlyNew){if(onlyNew&&File.Exists(f))return;string t=f+"."+Guid.NewGuid().ToString("N")+".tmp";File.WriteAllText(t,v,new UTF8Encoding(false));if(File.Exists(f))File.Replace(t,f,null);else File.Move(t,f);}
 static void Link(string folder,string name,string exe,string args){Directory.CreateDirectory(folder);Type shell=Type.GetTypeFromProgID("WScript.Shell");dynamic w=Activator.CreateInstance(shell);dynamic l=w.CreateShortcut(Path.Combine(folder,name+".lnk"));l.TargetPath=exe;l.Arguments=args;l.WorkingDirectory=Path.GetDirectoryName(exe);l.IconLocation=exe+",0";l.Description=name;l.Save();}
 static void Install(string root,bool test,Action<string> msg){
 if(!Environment.Is64BitOperatingSystem)throw new Exception("需要 64 位 Windows。");
 Directory.CreateDirectory(root);using(var installLock=new FileStream(Path.Combine(root,"setup.lock"),FileMode.OpenOrCreate,FileAccess.ReadWrite,FileShare.None)){
 string editions=Path.Combine(root,"editions");Directory.CreateDirectory(editions);string final=Path.Combine(editions,Edition);
 if(!Directory.Exists(final)){
 string work=Path.Combine(editions,".install-"+Guid.NewGuid().ToString("N"));Directory.CreateDirectory(work);
 string dest=Path.Combine(work,"edition");Directory.CreateDirectory(dest);
 try{msg("正在校验安装文件…");string arch=Path.Combine(work,"payload.7z");Resource("payload",arch);using(var x=File.OpenRead(arch))if(Hash(x)!=Digest)throw new Exception("安装文件校验失败。");
 string ext=Path.Combine(work,"7z.exe");Resource("extractor",ext);Resource("extractorLib",Path.Combine(work,"7z.dll"));
 msg("正在安装独立客户端和蜜桃主题…");var pr=new ProcessStartInfo(ext,"x "+Q(arch)+" -o"+Q(dest)+" -y -bd -bso0 -bsp0");pr.CreateNoWindow=true;pr.UseShellExecute=false;pr.WorkingDirectory=work;using(var c=Process.Start(pr)){c.WaitForExit();if(c.ExitCode!=0)throw new IOException("解压失败，原有版本保持不变。");}
 foreach(var f in new[]{"base/CindyHanddrawn.exe","base/update.cjs","base/peach.cindy","seed/apps/ripgrep-bin/win32-x64/rg.exe","seed/apps/desktop/.peach-native/launch/handdrawn-startup-r2.ready","toolchain/node.exe","seed/node_modules/electron/dist/electron.exe","seed/apps/desktop/.peach-native/build/index.js","seed/apps/desktop/.peach-native/renderer/main_window/index.html"})if(!File.Exists(Path.Combine(dest,f)))throw new IOException("安装内容不完整。");
 Directory.Move(dest,final);
 }finally{try{if(Path.GetDirectoryName(work)==editions&&Path.GetFileName(work).StartsWith(".install-")&&(File.GetAttributes(work)&FileAttributes.ReparsePoint)==0)Directory.Delete(work,true);}catch{}}
 }
 msg("正在保留个人设置并配置启动入口…");var launcher=Path.Combine(root,"CindyHanddrawn.exe");string packaged=Path.Combine(final,"base","CindyHanddrawn.exe");
 if(!File.Exists(launcher))File.Copy(packaged,launcher);else {bool same;using(var a=File.OpenRead(launcher))using(var b=File.OpenRead(packaged))same=Hash(a)==Hash(b);if(!same){string t=launcher+"."+Guid.NewGuid().ToString("N");File.Copy(packaged,t);File.Replace(t,launcher,null);}}
 string activeFile=Path.Combine(root,"active.json");bool selectSeed=true;
 if(File.Exists(activeFile)){
 var prev=new JavaScriptSerializer().Deserialize<System.Collections.Generic.Dictionary<string,object>>(File.ReadAllText(activeFile));
 var previousVersion=new Version((string)prev["version"]);
 var seedVersion=new Version("0.1.157");
 var previousRepo=Path.GetFullPath(Path.Combine(root,(string)prev["repo"]));
 var currentSeed=Path.GetFullPath(Path.Combine(final,"seed"));
 var previousLaunch=Path.Combine(previousRepo,"apps","desktop",".peach-native","launch");
 var previousWithinInstall=previousRepo.StartsWith(Path.GetFullPath(root).TrimEnd('\\')+"\\",StringComparison.OrdinalIgnoreCase);
 selectSeed=!previousWithinInstall||previousVersion<seedVersion||(previousVersion==seedVersion && !File.Exists(Path.Combine(previousLaunch,"handdrawn-startup-r2.ready")));
 if(selectSeed && !String.Equals(previousRepo,currentSeed,StringComparison.OrdinalIgnoreCase))Atomic(Path.Combine(root,"previous.json"),File.ReadAllText(activeFile),false);
 }
 if(selectSeed)Atomic(activeFile,"{\"version\":\"0.1.157\",\"repo\":\"editions/"+Edition+"/seed\"}",false);

 Atomic(Path.Combine(root,"edition.txt"),Edition,false);
 if(!test){
 foreach(var folder in new[]{Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),Environment.GetFolderPath(Environment.SpecialFolder.Programs)}){
 Link(folder,"Cindy 手绘版",launcher,"");
 Link(folder,"Cindy 手绘版（旧资料）",launcher,"--independent");
 }
 Link(Environment.GetFolderPath(Environment.SpecialFolder.Programs),"Cindy 手绘版更新状态",launcher,"--update-status");Process.Start(launcher);}
 }}
 [STAThread]static int Main(string[] args){bool qa=args.Length==2&&args[0]=="--qa";string root=qa?Path.GetFullPath(args[1]):Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Programs","CindyHanddrawnEdition");
 if(qa){if(!root.StartsWith(Path.GetTempPath().TrimEnd('\\')+"\\CindyHanddrawnInstallQA-",StringComparison.OrdinalIgnoreCase))return 11;try{Install(root,true,x=>{});return 0;}catch(Exception e){Directory.CreateDirectory(root);File.WriteAllText(Path.Combine(root,"qa-error.txt"),e.ToString());return 1;}}
 Application.EnableVisualStyles();var win=new Form(){Text="Cindy 手绘版",ClientSize=new Size(420,128),StartPosition=FormStartPosition.CenterScreen,FormBorderStyle=FormBorderStyle.FixedDialog,ControlBox=false,Font=new Font("Microsoft YaHei UI",10),Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath)};
 var label=new Label(){Left=22,Top=19,Width=380,Height=35,Text="正在准备安装…"};var bar=new ProgressBar(){Left=23,Top=68,Width=374,Height=12,Style=ProgressBarStyle.Marquee};win.Controls.Add(label);win.Controls.Add(bar);int code=0;
 win.Shown+=async (s,e)=>{try{await Task.Run(()=>Install(root,false,t=>win.BeginInvoke((Action)(()=>label.Text=t))));}catch(Exception ex){code=1;MessageBox.Show(win,ex.Message,"安装未完成",MessageBoxButtons.OK,MessageBoxIcon.Error);}finally{win.Close();}};Application.Run(win);return code;}
}
