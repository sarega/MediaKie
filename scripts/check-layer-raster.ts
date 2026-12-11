import {applyCandidate,composeDecomposition,drawLayers,moveLayer,newLayer,patchLayer,
  type LayerCandidate,type LayerDocument,type LayerProject} from '../src/models/layers';

const width = 12, height = 8;
const create = () => Object.assign(document.createElement('canvas'),{width,height});
const output = create();
const ctx = output.getContext('2d',{willReadFrequently:true})!;
const shapes = [
  {url:'background',format:'jpeg',color:'#fff',box:[0,0,width,height]},
  {url:'red',format:'png',color:'#f00',box:[1,1,4,3]},
  {url:'blue',format:'png',color:'#00f',box:[3,2,3,3]},
  {url:'green',format:'png',color:'#0f0',box:[8,4,2,2]},
  {url:'candidate',format:'png',color:'#ff0',box:[3,2,3,3]},
];
function equal(value:unknown, expected:unknown, label:string) {
  if (JSON.stringify(value) !== JSON.stringify(expected)) throw new Error(label+' failed');
}
function paint(context:CanvasRenderingContext2D,shape:typeof shapes[number]) {
  const [x,y,w,h] = shape.box;
  context.fillStyle = shape.color;
  context.fillRect(x,y,w,h);
}
async function run() {
  const images = new Map<string,CanvasImageSource>();
  for (const shape of shapes) {
    const canvas = create();
    paint(canvas.getContext('2d')!,shape);
    const image = new Image();
    image.src = canvas.toDataURL(shape.format === 'jpeg'?'image/jpeg':'image/png');
    await image.decode();
    images.set(shape.url,image);
  }
  const reference = create();
  const ref = reference.getContext('2d')!;
  shapes.slice(0,4).forEach(shape => paint(ref,shape));
  const original:LayerDocument = {id:'fixture',width,height,original:'background',originalWidth:width,originalHeight:height,
    layers:[newLayer('background',0,width,height)]};
  const results = shapes.slice(0,4).map(shape => ({url:shape.url,format:shape.format,width,height,transparent:shape.format==='png'}));
  const {doc,warning} = composeDecomposition(original,[results[1],results[0],...results.slice(2)],6,24);
  equal(warning,undefined,'Background identification');
  equal(doc.layers.length,4,'Four layers loaded');
  equal(doc.decomposition?.urls.length,4,'Retained output count');
  const render = (document:LayerDocument) => drawLayers(ctx,document,images);
  const raster = () => [...ctx.getImageData(0,0,width,height).data];
  const pixel = (x:number,y:number) => [...ctx.getImageData(x,y,1,1).data];
  render(doc);
  const before = raster();
  equal(before,[...ref.getImageData(0,0,width,height).data],'Reference composite');
  const [background,red,blue,green] = doc.layers;
  render(patchLayer(doc,blue.id,{visible:false}));
  equal(pixel(3,2),[255,0,0,255],'Visibility overlap');
  equal(pixel(8,4),[0,255,0,255],'Visibility leaves green unchanged');
  render(patchLayer(doc,green.id,{x:1,y:-1,scale:1.5}));
  equal(pixel(8,4),[255,255,255,255],'Movement vacates original pixels');
  equal(pixel(3,2),[0,0,255,255],'Move and scale leave blue unchanged');
  render(moveLayer(doc,red.id,1));
  equal(pixel(3,2),[255,0,0,255],'Reorder');
  render(patchLayer(doc,blue.id,{opacity:.5}));
  equal(pixel(3,2).map((value,index) => Math.abs(value-[128,0,128,255][index]) <= 2),[true,true,true,true], 'Opacity actual '+pixel(3,2));
  render(doc);
  equal(raster(),before,'Undo restores raster');
  const candidate:LayerCandidate = {documentId:doc.id,targetId:blue.id,baseLayer:blue,url:'candidate',width,height,x:0,y:0,scale:1,
    hasTransparency:true,jobId:'mock-job',prompt:'Change blue to yellow',estimatedCredits:4};
  const unopened = {...doc};
  equal(unopened,doc,'Candidate arrives separately');
  render(unopened);
  equal(raster(),before,'Discard leaves composition unchanged');
  const preview = applyCandidate(doc,candidate,false)!;
  equal(preview.layers[2].revisions,[],'Preview adds no revision');
  const replacement = applyCandidate(doc,candidate,true)!;
  equal(replacement.layers.filter(layer => layer.id !== blue.id),[background,red,green],'Only selected layer replaced');
  equal(replacement.layers[2].revisions[0].jobId,'mock-job','Candidate job provenance');
  equal(applyCandidate({...doc,id:'other'},candidate,true),null,'Cross-document candidate rejected');
  equal(applyCandidate(patchLayer(doc,blue.id,{x:2}),candidate,true),null,'Stale candidate rejected');
  equal(applyCandidate({...doc,layers:[background,red,green]},candidate,true),null,'Deleted target rejected');
  render(replacement);
  equal(pixel(3,2),[255,255,0,255],'Replacement pixels');
  const transparent = patchLayer(replacement,background.id,{visible:false});
  render(transparent);
  equal(pixel(0,0),[0,0,0,0],'Transparent untouched pixels');
  const blob = await new Promise<Blob|null>(resolve => output.toBlob(resolve,'image/png'));
  const bitmap = await createImageBitmap(blob!);
  equal([bitmap.width,bitmap.height],[width,height],'PNG export dimensions');
  ctx.clearRect(0,0,width,height);
  ctx.drawImage(bitmap,0,0);
  equal(pixel(0,0),[0,0,0,0],'PNG export preserves alpha');

  const project:LayerProject = {doc:replacement,undo:[doc],redo:[],pending:null,candidate};
  const saved = JSON.stringify(project);
  const reopened = JSON.parse(saved) as LayerProject;
  equal(reopened,project,'Saved document restores originals and revisions');
  render(reopened.doc!);
  equal(pixel(3,2),[255,255,0,255],'Reopened composite');
  const ambiguous = composeDecomposition(doc,[results[0],{...results[1],width:2}],4);
  equal(Boolean(ambiguous.warning),true,'Ambiguous coordinates flagged');
  equal(ambiguous.doc.layers,doc.layers,'Ambiguous decomposition preserves composition');
}

void run().then(() => {document.body.textContent = 'LAYER_RASTER_PASS';},error => {
  document.body.textContent = 'LAYER_RASTER_FAIL '+String(error);
});
