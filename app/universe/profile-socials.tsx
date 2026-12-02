import Image from "next/image";
import { useRef } from "react";

export function ProfileSocials(){
  const qr=useRef<HTMLDialogElement>(null);
  return <>
    <div className="profile-socials" role="group" aria-label="社交平台">
      <a className="profile-icon github" href="https://github.com/Ankkaya" target="_blank" rel="noopener noreferrer" aria-label="GitHub 主页" title="GitHub"/>
      <button className="profile-icon wechat" type="button" aria-haspopup="dialog" aria-label="查看微信公众号二维码" title="微信公众号" onClick={()=>qr.current?.showModal()}/>
      <a className="profile-icon rednote" href="https://xhslink.cn/o/7Y7rA6tZD0i" target="_blank" rel="noopener noreferrer" aria-label="小红书主页" title="小红书"/>
    </div>
    <dialog ref={qr} className="profile-qr" aria-label="微信公众号二维码" onKeyDown={e=>e.stopPropagation()}
      onClick={e=>{if(e.target===qr.current)qr.current?.close();}}>
      <div className="profile-qr-frame">
        <Image unoptimized src="/social/wechat-qr.jpg" width={258} height={258} alt="扫码关注 Ankkaya李奥飞 的微信公众号"/>
        <button type="button" aria-label="关闭二维码" onClick={()=>qr.current?.close()}>×</button>
      </div>
    </dialog>
  </>;
}
