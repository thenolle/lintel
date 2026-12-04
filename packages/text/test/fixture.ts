export const FONT_TEXT = `info face="Test Font" size=10 bold=0 italic=0
common lineHeight=10 base=8 scaleW=64 scaleH=32 pages=1 packed=0
page id=0 file="font_0.png"
chars count=6
char id=32 x=0 y=0 width=0 height=0 xoffset=0 yoffset=8 xadvance=4 page=0 chnl=15
char id=63 x=18 y=0 width=6 height=8 xoffset=0 yoffset=1 xadvance=7 page=0 chnl=15
char id=65 x=0 y=0 width=6 height=8 xoffset=0 yoffset=1 xadvance=7 page=0 chnl=15
char id=66 x=6 y=0 width=6 height=8 xoffset=1 yoffset=1 xadvance=7 page=0 chnl=15
char id=86 x=12 y=0 width=6 height=8 xoffset=0 yoffset=1 xadvance=7 page=0 chnl=15
char id=105 x=24 y=0 width=2 height=8 xoffset=1 yoffset=1 xadvance=4 page=0 chnl=15
kernings count=1
kerning first=65 second=86 amount=-2
`

export const FONT_JSON = {
  info: { face: 'Test Font', size: 10 },
  common: { lineHeight: 10, base: 8, scaleW: 64, scaleH: 32 },
  pages: ['font_0.png'],
  chars: [
    { id: 32, x: 0, y: 0, width: 0, height: 0, xoffset: 0, yoffset: 8, xadvance: 4, page: 0 },
    { id: 63, x: 18, y: 0, width: 6, height: 8, xoffset: 0, yoffset: 1, xadvance: 7, page: 0 },
    { id: 65, x: 0, y: 0, width: 6, height: 8, xoffset: 0, yoffset: 1, xadvance: 7, page: 0 },
    { id: 66, x: 6, y: 0, width: 6, height: 8, xoffset: 1, yoffset: 1, xadvance: 7, page: 0 },
    { id: 86, x: 12, y: 0, width: 6, height: 8, xoffset: 0, yoffset: 1, xadvance: 7, page: 0 },
    { id: 105, x: 24, y: 0, width: 2, height: 8, xoffset: 1, yoffset: 1, xadvance: 4, page: 0 }
  ],
  kernings: [{ first: 65, second: 86, amount: -2 }]
}
