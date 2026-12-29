import { ui } from '../../i18n';
import type { DesignStroke } from '../../models/workshopDesign';
import { paper, poster } from './art.js';

// The pilot poster is made of two ordinary Library inputs and editable ink.
// Loading the example requires an explicit action and follows the same import path.
export async function posterExample() {
  const sea = paper(1200,800), palette = paper(900,600);
  poster(palette,{theme:0},undefined);
  const g = sea.getContext('2d');
  const sky = g.createLinearGradient(0,0,0,800);
  sky.addColorStop(0,'#f6ebd0');
  sky.addColorStop(.7,'#ffedc7');
  sky.addColorStop(1,'#9ec8c5');
  g.fillStyle = sky;
  g.fillRect(0,0,1200,800);
  g.strokeStyle = '#496672';
  g.lineWidth = 2;
  g.stroke(new Path2D('M0 339L110 386 282 460 375 425 530 530 724 349 864 393 981 292 1200 445 M0 455L254 520 350 496 482 550 615 545 856 470 930 485 1100 388 1200 461 M0 566H1200 M45 576H1155'));
  for (let i=0; i<82; i++) {
    g.globalAlpha = .13+(i%4)*.12;
    g.fillStyle = '#416775';
    g.fillRect((i*157)%1150, 590+(i*31)%199, 20+(i*49)%126, i%2+1);
  }
  const ink = (points: number[], size=5): DesignStroke => ({points,color:'#17354c',size});
  const strokes: DesignStroke[] = [
    ink([365,573,712,573,656,612,409,610,365,573]), ink([537,190,537,590],7),
    ink([537,190,450,217,537,240,537,190],4),
    ink([516,296,402,537,517,544,516,296]),
    ink([556,222,726,519,554,550,556,222]),
    ...Array.from({length:11},(_,i)=>ink([505,354+16*i,492-7*i,369+16*i],2)),
    ink([435,632,662,632],3), ink([495,650,594,650],3),
  ];
  const file = (canvas: HTMLCanvasElement, name: string) => new Promise<File>((resolve,reject) =>
    canvas.toBlob(blob=>blob ? resolve(new File([blob],name+'.png',{type:'image/png'})) : reject(Error('Unable to import this image.'))));
  return {
    files: await Promise.all([file(sea,ui('Coastline')),file(palette,ui('Cinema colors'))]), strokes,
    name:ui('Cinema poster'), note:ui('The last evening before the cinema closes.'),
    direction:ui('Keep the sailboat lines and try two positions for the moon.'),
  };
}
