/** Central 16-bit palette tokens (numeric colors for Phaser draw APIs). */
export const COLORS = {
  background: 0x120b1c,
  panel: 0x261437,
  panelAlt: 0x321c49,
  panelRaised: 0x3d2358,
  border: 0x6b3e70,
  borderDim: 0x412a56,
  focus: 0xffe066,
  text: 0xfff0f6,
  textMuted: 0xc7b4d8,
  textDim: 0x8d76a3,
  accent: 0xf4a7c3,
  accentDark: 0x9b4f78,
  success: 0x8be28b,
  danger: 0xff6b7a,
  warning: 0xffc857,
  overlay: 0x000000,
  heatLow: 0x8be28b,
  heatWatch: 0xffe066,
  heatHigh: 0xffa94d,
  heatCritical: 0xff6b7a,
  heatBust: 0xd7263d,
  hpBackdrop: 0x1d112c,
} as const;

export type ColorToken = keyof typeof COLORS;

export function colorToCss(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}
