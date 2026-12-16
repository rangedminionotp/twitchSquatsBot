using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading.Tasks;
using System.Runtime.InteropServices.WindowsRuntime;
using Windows.Graphics.Imaging;
using Windows.Media.Capture;
using Windows.Media.Capture.Frames;
using Windows.Media.MediaProperties;

class ExerfriesReader {
    static int Main(string[] args) {
        try { Run(args).GetAwaiter().GetResult(); return 0; }
        catch (Exception e) { Console.Error.WriteLine(e.GetType().Name+" "+e.HResult); return 1; }
    }
    static async Task Run(string[] args) {
        if(args.Length==1 && args[0]=="list") {
            Console.OutputEncoding = new UTF8Encoding(false);
            foreach(var g in await MediaFrameSourceGroup.FindAllAsync())
                if(g.SourceInfos.Any(s=>s.SourceKind==MediaFrameSourceKind.Color))
                    Console.WriteLine(Convert.ToBase64String(Encoding.UTF8.GetBytes(g.Id))+"\t"+g.DisplayName);
            return;
        }
        if(args.Length!=1 || args[0]!="read") throw new ArgumentException();
        string id=Encoding.UTF8.GetString(Convert.FromBase64String(Console.ReadLine()));
        var group=await MediaFrameSourceGroup.FromIdAsync(id);
        if(group==null || group.Id!=id) throw new IOException();
        using(var camera=new MediaCapture()) {
            var options=new MediaCaptureInitializationSettings {
                SourceGroup=group, StreamingCaptureMode=StreamingCaptureMode.Video,
                MemoryPreference=MediaCaptureMemoryPreference.Cpu,
                SharingMode=MediaCaptureSharingMode.SharedReadOnly
            };
            await camera.InitializeAsync(options);
            foreach(var info in group.SourceInfos.Where(s=>s.SourceKind==MediaFrameSourceKind.Color &&
                (s.MediaStreamType==MediaStreamType.VideoPreview || s.MediaStreamType==MediaStreamType.VideoRecord))
                .OrderBy(s=>s.MediaStreamType==MediaStreamType.VideoPreview?0:1)) {
                MediaFrameSource source;
                if(!camera.FrameSources.TryGetValue(info.Id,out source)) continue;
                MediaFrameReader reader;
                try { reader=await camera.CreateFrameReaderAsync(source,MediaEncodingSubtypes.Bgra8); }
                catch (Exception) { reader=await camera.CreateFrameReaderAsync(source); }
                using(reader) {
                    reader.AcquisitionMode=MediaFrameReaderAcquisitionMode.Realtime;
                    reader.FrameArrived+=(sender,e)=>{};
                    if(await reader.StartAsync()!=MediaFrameReaderStartStatus.Success) continue;
                    try {
                        using(var output=new BinaryWriter(Console.OpenStandardOutput())) {
                            byte[] buffer=null;
                            while(Console.ReadLine()=="frame") {
                                using(var frame=reader.TryAcquireLatestFrame()) {
                                    if(frame==null || frame.VideoMediaFrame==null || frame.VideoMediaFrame.SoftwareBitmap==null) {
                                        output.Write(0);output.Flush();continue;
                                    }
                                    using(var bmp=frame.VideoMediaFrame.SoftwareBitmap)
                                    using(var rgb=SoftwareBitmap.Convert(bmp,BitmapPixelFormat.Bgra8)) {
                                        int size=checked(rgb.PixelWidth*rgb.PixelHeight*4);
                                        if(buffer==null || buffer.Length!=size) buffer=new byte[size];
                                        rgb.CopyToBuffer(buffer.AsBuffer());
                                        output.Write(rgb.PixelWidth);output.Write(rgb.PixelHeight);
                                        output.Write(buffer);output.Flush();
                                    }
                                }
                            }
                        }
                    } finally { await reader.StopAsync(); }
                    return;
                }
            }
            throw new IOException();
        }
    }
}
