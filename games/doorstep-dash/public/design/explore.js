// The map explorer (Dec 2026). One view at a time: picking another swaps the one iframe's address, so a phone never
// runs two 3D scenes at once. The choice is kept in the address (#sloans, #route...), so a link opens the same view.
// Names are the ones the game shows (MAPS in index.html: each stop's name, with its neighborhood under it). The level
// keys are what level-sandbox.js matches against a stop's neighborhood + name.
const VIEWS = [
  {id:'route', name:'Route map', sub:'Denver · the whole route', src:'map-sandbox.html?view=1'},
  {id:'sloans', name:"The Pelican at Sloan's", sub:"Stop 1 · Sloan's Lake"},
  {id:'hogback', name:'Hogback Hollow', sub:'Stop 2 · Ken Caryl'},
  {id:'raven', name:'Little Raven Flats', sub:'Stop 3 · Commons Park'},
  {id:'almanac', name:'The Almanac Lofts', sub:'Stop 4 · Uptown'},
  {id:'canalside', name:'Canalside Commons', sub:'Stop 5 · Indian Creek'},
  {id:'buffalo', name:'Buffalo Grass Homes', sub:'Stop 6'},
  {id:'sorting', name:'The Sorting Room', sub:'Secret stop · open in Free Play'},
];
VIEWS.forEach(v => { if (!v.src) v.src = 'level-sandbox.html?level=' + v.id + '&view=1'; });

const list = document.getElementById('list'), pick = document.getElementById('pick'), frame = document.getElementById('view');
list.innerHTML = VIEWS.map(v => `<a href="#${v.id}" data-id="${v.id}"><b>${v.name}</b><small>${v.sub}</small></a>`).join('');
pick.innerHTML = VIEWS.map(v => `<option value="${v.id}">${v.name}</option>`).join('');
pick.onchange = () => { location.hash = pick.value; };

let shown = null;
function show(){
  const v = VIEWS.find(q => q.id === location.hash.slice(1)) || VIEWS[0];
  list.querySelectorAll('a').forEach(a => a.toggleAttribute('aria-current', a.dataset.id === v.id));
  pick.value = v.id; document.title = 'Doorstep Dash · ' + v.name;
  if (shown === v.id) return; shown = v.id;
  frame.title = v.name + ' (3D view)';
  frame.contentWindow ? frame.contentWindow.location.replace(new URL(v.src, location.href).href) : (frame.src = v.src);   // (replace: the views don't pile up in Back)
}
addEventListener('hashchange', show);
show();
