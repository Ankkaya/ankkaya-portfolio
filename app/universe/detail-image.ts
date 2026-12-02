export type DetailImage=ImageBitmap|HTMLImageElement;

export async function loadDetailImage(path:string,flipY:boolean,signal:AbortSignal):Promise<DetailImage>{
  const response=await fetch("/solar/"+path,{signal});
  if(!response.ok)throw new Error("Cannot load "+path);
  const blob=await response.blob();
  if(typeof createImageBitmap==="function"){
    try{
      return await createImageBitmap(blob,{imageOrientation:flipY?"flipY":"from-image",premultiplyAlpha:"none",colorSpaceConversion:"none"});
    }catch{signal.throwIfAborted();}
  }
  const url=URL.createObjectURL(blob),image=new Image();
  try{
    image.src=url;await image.decode();return image;
  }finally{URL.revokeObjectURL(url);}
}

export function releaseImage(image:DetailImage){
  if("close" in image)image.close();
}
