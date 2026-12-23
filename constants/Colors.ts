export const palette = {
  rose: '#E85D9E', roseDark: '#C9447E', blush: '#F8C8DC', softPink: '#FFF1F6',
  surface: '#FFFCFD', plum: '#382638', mauve: '#806F7B', border: '#F0DFE8',
  champagne: '#F7DFA5', green: '#32866A', white: '#FFFFFF',
} as const;

export default {
  light: { text: palette.plum, background: palette.softPink, tint: palette.rose, tabIconDefault: '#B8A1AD', tabIconSelected: palette.rose },
  dark: { text: palette.plum, background: palette.softPink, tint: palette.rose, tabIconDefault: '#B8A1AD', tabIconSelected: palette.rose },
};
