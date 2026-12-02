import Image from "next/image";

export function ProjectReport(){
  return <div className="project-report">
    <div className="project-copy">
      <p className="project-type">Chrome / Edge 浏览器扩展</p>
      <p className="project-summary">集中保存跨网站的视频进度，在支持的播放器里接着上次的位置看。</p>
      <p>观看记录默认保存在本机，无需账号。跨设备使用时，可开启端到端加密同步。</p>
    </div>
    <Image className="project-preview" unoptimized src="/projects/video-tracker.png" width={380} height={592}
      alt="VideoTracker 扩展弹窗，展示如何查找未看完的视频并继续播放"/>
    <div className="project-links">
      <a href="https://video-tracker.ankkaya.top/" target="_blank" rel="noopener noreferrer">项目官网 ↗</a>
      <a href="https://github.com/Ankkaya/video-tracker" target="_blank" rel="noopener noreferrer">GitHub 源码 ↗</a>
    </div>
  </div>;
}
