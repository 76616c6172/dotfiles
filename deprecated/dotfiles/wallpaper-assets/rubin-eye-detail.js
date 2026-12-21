/* v28-only local contrast correction. Source-space coordinates follow the
 * closed lash lines in rick-rubin-source.webp; the shared v26 atlas is untouched.
 * No painted eye shapes: only existing glyph alpha is reweighted, once at boot.
 */
const RubinEyeDetail = (() => {
  const SOURCE_CROP_X = 380;
  const ATLAS_WIDTH = 1220, ATLAS_HEIGHT = 1080;
  const EYES = [
    { points: [[1048,274],[1065,279],[1083,283],[1101,283],[1118,280],[1132,274]], box: [1036,256,1144,302] },
    { points: [[1174,273],[1187,278],[1200,281],[1211,280],[1221,277]], box: [1164,257,1231,299] },
  ];

  function weights(u, v) {
    const x = u * ATLAS_WIDTH + SOURCE_CROP_X, y = v * ATLAS_HEIGHT;
    let lash = 0, surround = 0;
    for (const eye of EYES) {
      const [x0,y0,x1,y1] = eye.box;
      if (x < x0 || x > x1 || y < y0 || y > y1) continue;
      const cx=(x0+x1)/2, cy=(y0+y1)/2;
      // Compact cosine feather: exactly zero outside each small eye region.
      const window = Math.cos((x-cx)/(x1-x0)*Math.PI) ** 2
        * Math.cos((y-cy)/(y1-y0)*Math.PI) ** 2;
      surround = Math.max(surround, window);
      const points = eye.points;
      for (let i=1; i<points.length; i++) {
        const [ax,ay]=points[i-1], [bx,by]=points[i];
        if (x < ax || x > bx) continue;
        const t=(x-ax)/(bx-ax);
        const lineY=ay+(by-ay)*t;
        const endFeather = Math.sin(Math.PI*(x-points[0][0])/(points.at(-1)[0]-points[0][0]));
        // Slightly broader beneath the seam catches the downturned lash tips.
        const distance=(y-lineY)/(y>lineY ? 3.8 : 2.8);
        lash = Math.max(lash, Math.exp(-distance*distance*.5) * endFeather);
      }
    }
    return { lash, surround };
  }

  function apply(context) {
    const width=context.canvas.width, height=context.canvas.height;
    for (const eye of EYES) {
      const [sx0,sy0,sx1,sy1]=eye.box;
      const x0=Math.floor((sx0-SOURCE_CROP_X)/ATLAS_WIDTH*width);
      const y0=Math.floor(sy0/ATLAS_HEIGHT*height);
      const x1=Math.ceil((sx1-SOURCE_CROP_X)/ATLAS_WIDTH*width);
      const y1=Math.ceil(sy1/ATLAS_HEIGHT*height);
      const image=context.getImageData(x0,y0,x1-x0,y1-y0);
      for (let y=0;y<image.height;y++) for (let x=0;x<image.width;x++) {
        const index=(y*image.width+x)*4+3;
        const alpha=image.data[index];
        if (!alpha) continue; // Preserve all gaps between the original ASCII strokes.
        const {lash,surround}=weights((x0+x+.5)/width,(y0+y+.5)/height);
        const gain=1 + .95*lash - .26*surround*(1-lash);
        image.data[index]=Math.min(255,Math.round(alpha*gain));
      }
      context.putImageData(image,x0,y0);
    }
  }

  return { apply, weights };
})();
