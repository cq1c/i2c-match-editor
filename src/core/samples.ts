import { asc } from './format';

export interface Sample { name: string; txt: string }

export const SAMPLES = {
  eeprom: { name: 'EEPROM 页写 · ASCII', txt: 'S A0 00 40 ' + asc('TEMP=+23.5C;ID=SN0042;FW=v1.08\r\n') + ' P' },
  sensor: { name: '温度传感器读取 · 有符号', txt: 'S 90 00 Sr 91 FF 38 5A C3! P' },
  restart: { name: 'restart 帧 · 写寄存器再读', txt: 'S A0 10 Sr A1 77 88! P' },
  write: { name: '普通写', txt: 'S A0 12 34 P' },
  read: { name: '普通读', txt: 'S A1 AB CD! P' },
  nack: { name: '地址无应答 · NACK', txt: 'S 3C! P' },
} satisfies Record<string, Sample>;

export type SampleKey = keyof typeof SAMPLES;
export const isSampleKey = (k: string): k is SampleKey => k in SAMPLES;
