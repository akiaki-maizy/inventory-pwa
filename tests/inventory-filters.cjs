const assert=require('node:assert/strict');
global.window=global;
require('../v2/inventory-filters.js');
const products=[
  {id:'a',name:'A 食材',spec:'５００ｇ',jan:'4900000000000',supplierId:'s2',supplier:'旧名称',categoryId:'meat',locationId:'root',expiryManaged:true},
  {id:'b',name:'B 消耗品',supplierId:'s1',categoryId:'paper',locationId:'other',expiryManaged:false},
  {id:'c',name:'C 食材',supplierId:'s1',categoryId:'veg',locationId:'root',expiryManaged:true},
  {id:'d',name:'D 未設定',locationId:'other'},
  {id:'e',name:'E 停止',active:false,supplierId:'s1',categoryId:'meat',expiryManaged:false},
  {id:'f',name:'F 旧登録',supplier:'旧取引先',categoryId:'missing',expiryManaged:false},
  {id:'g',name:'G 旧仕入先',supplierId:'s3',categoryId:'closed',expiryManaged:false},
  {id:'h',name:'H 参照不明',supplierId:'missing',expiryManaged:false}
];
const suppliers=[{id:'s2',name:'Z社'},{id:'s1',name:'A社'},{id:'s3',name:'停止社',active:false},{id:'s4',name:'未使用停止社',active:false}];
const categories=[{id:'food',name:'A 食材'},{id:'meat',name:'肉',parentId:'food'},{id:'veg',name:'野菜',parentId:'food'},{id:'cons',name:'B 消耗品'},{id:'paper',name:'紙',parentId:'cons'},{id:'closed',name:'旧分類',active:false}];
const lots=[{productId:'b',locationId:'shelf',qty:2},{productId:'f',locationId:'shelf',qty:0}];
const model=InventoryFilters.build(products,suppliers,categories);
const ids=(filters={},scope=null)=>InventoryFilters.select(model,filters,scope,lots).map(p=>p.id);
let count=0;function eq(a,b){assert.deepEqual(a,b);count++;}
eq(ids(),['a','b','c','d','f','g','h']);
eq(ids({query:'500g'}),['a']);
eq(ids({query:'Z社'}),['a']);
eq(ids({query:'旧名称'}),[]);
eq(ids({query:'4900000000000'}),['a']);
eq(ids({query:'消耗品'}),['b']);
eq(ids({category:'id:food'}),['a','c']);
eq(ids({category:'id:cons'}),['b']);
eq(ids({category:'id:meat'}),['a']);
eq(ids({supplier:'id:s1',category:'id:food',expiry:'managed'}),['c']);
eq(ids({supplier:'id:s1',category:'id:food',expiry:'none'}),[]);
eq(ids({expiry:'none'}),['b','f','g','h']);
eq(ids({expiry:'managed'}),['a','c','d']);
eq(ids({supplier:'legacy:旧取引先'}),['f']);
eq(ids({supplier:'none'}),['d']);
eq(ids({supplier:'unknown'}),['h']);
eq(ids({category:'unknown'}),['f']);
eq(ids({supplier:'id:s3'}),['g']);
eq(ids({category:'id:closed'}),['g']);
eq(model.supplierOptions.some(o=>o.value==='id:s4'),false);
eq(model.supplierOptions.find(o=>o.value==='id:s3').label,'停止社（停止中）');
eq(model.categoryOptions.find(o=>o.value==='id:closed').label,'旧分類（停止中）');
eq(ids({},new Set(['root','shelf'])),['a','b','c']);
eq(ids({expiry:'none'},new Set(['root','shelf'])),['b']);
eq(ids({sort:'nameDesc'}),['h','g','f','d','c','b','a']);
const bySupplier=ids({sort:'supplier'});eq(bySupplier.slice(0,3),['b','c','a']);eq(bySupplier.slice(-2).sort(),['d','h']);
const byCategory=ids({sort:'category'});eq(byCategory.slice(0,3),['a','c','b']);eq(byCategory.slice(-3).sort(),['d','f','h']);
eq(ids({sort:'expiryManaged'}),['a','c','d','b','f','g','h']);
eq(ids({sort:'expiryNone'}),['b','f','g','h','a','c','d']);
eq(products.map(p=>p.id),['a','b','c','d','e','f','g','h']);
console.log(`PASS: ${count} inventory filter/sort checks`);
