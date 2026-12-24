import fs from 'fs';import {secaoDoQuadro,SEMPRE} from '../frontend/src/v2/montarLista.js';import {nomesDaLista,nomeItem} from '../frontend/src/produtoDisplay.js';import {iconeDaLista} from '../frontend/src/v2/iconesLista.js';
import {chaveItemLista} from './src/normaliza/categoria.js';import {casaNomeLista} from './src/ingest/reconciliarLista.js';import {skusDoNome} from './src/routes/lista.js';
const l=JSON.parse(fs.readFileSync(process.argv[2])).map(x=>({id:x.nome,nome_canonico:x.nome}));
const nd=nomesDaLista(SEMPRE.map(n=>({id:n,nome:n})));
for(const n of SEMPRE)console.log(n,'|',nd.get(n),'|',secaoDoQuadro(n),'|',iconeDaLista(n),'|',chaveItemLista(nomeItem(n)),'| BUSCA',skusDoNome(n,l).slice(0,4).map(x=>x.id).join('; '),'| RISCA',l.filter(x=>casaNomeLista(n,[x.id])).slice(0,4).map(x=>x.id).join('; '));
console.log(new Set(SEMPRE.map(n=>chaveItemLista(nomeItem(n)))).size,SEMPRE.length, ['Rolo de Cozinha Compacto','Saco Lixo','Guardanapo 2 Folhas','Fio Dentário','Papel Higiênico 3 Folhas'].map(n=>chaveItemLista(nomeItem(n))));process.exit(0)
