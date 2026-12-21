// Run: node --test dotfiles/wallpaper-assets/rubin-*.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const scope = vm.createContext({});
vm.runInContext(readFileSync(join(__dirname, 'rubin-eye-detail.js'), 'utf8'), scope);
const detail = vm.runInContext('RubinEyeDetail', scope);
const at = (x,y) => detail.weights((x-380)/1220,y/1080);

test('masks follow both closed lash curves and are absent elsewhere', () => {
  assert.ok(at(1091,283).lash > .95);
  assert.ok(at(1199,281).lash > .95);
  assert.ok(at(1091,283).surround > .8);
  assert.ok(at(1091,265).lash < .01);
  for (const [x,y] of [[900,280],[1148,280],[1091,200],[1091,400],[1235,280]]) {
    assert.equal(at(x,y).lash,0);
    assert.equal(at(x,y).surround,0);
  }
  for (let x=1020;x<1240;x+=2) for (let y=240;y<310;y+=2) {
    const weights=at(x,y);
    assert.ok(weights.lash >= 0 && weights.lash <= 1);
    assert.ok(weights.surround >= 0 && weights.surround <= 1);
  }
});

test('one-time correction changes only local alpha, never paints over glyph gaps', () => {
  const width=1220,height=1080;
  const pixels=new Uint8ClampedArray(width*height*4);
  for (let i=0;i<pixels.length;i+=4) {
    pixels[i]=235; pixels[i+1]=224; pixels[i+2]=204;
    pixels[i+3]=(i/4)%3===0 ? 0 : 100;
  }
  const before=pixels.slice();
  let reads=0,writes=0,readPixels=0;
  const context={
    canvas:{width,height},
    getImageData(x,y,w,h) {
      reads++;readPixels+=w*h;
      const data=new Uint8ClampedArray(w*h*4);
      for(let row=0;row<h;row++) data.set(pixels.subarray(((y+row)*width+x)*4,((y+row)*width+x+w)*4),row*w*4);
      return {width:w,height:h,data};
    },
    putImageData(image,x,y) {
      writes++;
      for(let row=0;row<image.height;row++) pixels.set(image.data.subarray(row*image.width*4,(row+1)*image.width*4),((y+row)*width+x)*4);
    },
  };
  detail.apply(context);
  assert.equal(reads,2);assert.equal(writes,2);
  assert.ok(readPixels<width*height*.01,'Read only the small eye patches');
  let boosted=0,quieted=0;
  for(let i=0;i<pixels.length;i+=4) {
    assert.equal(pixels[i],before[i]);
    assert.equal(pixels[i+1],before[i+1]);
    assert.equal(pixels[i+2],before[i+2]);
    if(before[i+3]===0) assert.equal(pixels[i+3],0);
    if(pixels[i+3]!==before[i+3]) {
      const x=(i/4)%width,y=Math.floor(i/4/width);
      const {lash,surround}=detail.weights((x+.5)/width,(y+.5)/height);
      assert.ok(lash>0 || surround>0,'Do not alter anything outside the eye masks');
      if(pixels[i+3]>before[i+3]) boosted++;else quieted++;
    }
  }
  assert.ok(boosted>100,'Strengthen the existing lash strokes');
  assert.ok(quieted>100,'Quiet competing surrounding texture');
});
