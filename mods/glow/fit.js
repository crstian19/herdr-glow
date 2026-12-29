// What each half of the mod can draw in the room it has. A size of 0 is not measured yet.

export const LOGO = { w: 204, h: 90 }; // logo.png is 360×159, shown at this size
const NARROW_HEADER = 420;

export const logoIsMark = ({ width, height }) => (width > 0 && width < LOGO.w + 16) || (height > 0 && height < LOGO.h);

export const headerShowsPlace = (width) => width === 0 || width >= NARROW_HEADER;
