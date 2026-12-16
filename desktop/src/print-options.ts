/**
 * How a sheet is handed to the print engine. Paper is described the way printers describe it: portrait (short side
 * first), with a landscape flag for sheets that are wider than tall. Giving it landscape-shaped paper with no flag
 * made the printer feed the page as portrait and cut the picture off.
 */
export function pagePrintOptions(widthMm: number, heightMm: number): { pageSize: { width: number; height: number }; landscape: boolean } {
    // Microns: 1 mm = 1000
    const short = Math.round(Math.min(widthMm, heightMm) * 1000);
    const long = Math.round(Math.max(widthMm, heightMm) * 1000);
    return { pageSize: { width: short, height: long }, landscape: widthMm > heightMm };
}
