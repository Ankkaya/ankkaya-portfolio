import { Select } from "radix-ui";
import type { ReactNode } from "react";

type Props = {
  label:string;
  value:number;
  options:ReadonlyArray<readonly [number,string]>;
  onChange:(value:number)=>void;
  children:ReactNode;
};

export function AtlasPicker({label,value,options,onChange,children}:Props){
  return <Select.Root value={String(value)} onValueChange={next=>onChange(Number(next))}>
    <Select.Trigger className="atlas-picker" aria-label={label} title={label}>
      {children}
      <Select.Icon className="atlas-picker-chevron" aria-hidden="true"><svg width="10" height="6" viewBox="0 0 10 6">
        <path d="m1 1 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5"/>
      </svg></Select.Icon>
    </Select.Trigger>
    <Select.Content position="popper" side="top" align="start" sideOffset={6} collisionPadding={10}
      className="atlas-picker-panel" aria-label={label}>
      <Select.Viewport className="atlas-picker-list">
        {options.map(([id,text])=><Select.Item key={id} value={String(id)} className="atlas-picker-option">
          <Select.ItemText>{text}</Select.ItemText>
          <Select.ItemIndicator aria-hidden="true">✓</Select.ItemIndicator>
        </Select.Item>)}
      </Select.Viewport>
    </Select.Content>
  </Select.Root>;
}
