// A split can leave a header very narrow. A width of 0 is not measured yet.

const NO_LABEL_BELOW = 340;
const NO_FOLDER_BELOW = 240;

export const headerFit = (width) => ({
  label: width === 0 || width >= NO_LABEL_BELOW,
  folder: width === 0 || width >= NO_FOLDER_BELOW,
});
