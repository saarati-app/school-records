'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{Pool}=require('pg'),{open}=require('../server-development/legacy-stage.cjs');
test('staff binding is durable, one-to-one and explicit across central sessions',async()=>{
 const pool=new Pool({connectionString:process.env.HANI_TEST_DB});
 try{
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('binding-m','binding-school','manager'),('binding-t','binding-school','teacher'),('binding-t2','binding-school','teacher'),('binding-p','binding-school','parent'),('binding-other','other-school','teacher')");
  const manager={id:'binding-m'},teacher={id:'binding-t'},s=open(pool),payload={schema:1,staff:[{id:'local-1',name:'معلم اصطناعي'},{id:'local-2',name:'معلم اصطناعي ثان'}],events:[]};
  await s.write(manager,{revision:0,expectedAccount:manager.id,payload});
  const request={expectedAccount:manager.id,revision:1,source:'local-1',target:teacher.id};
  await assert.rejects(s.bindTeacher(teacher,request),{status:403});await assert.rejects(s.bindTeacher(manager,{...request,revision:0}),{status:409});
  await assert.rejects(s.bindTeacher(manager,{...request,target:'binding-other'}),{status:400});
  await assert.rejects(s.bindTeacher(manager,{...request,target:'binding-p'}),{status:400});
  await assert.rejects(s.bindTeacher(manager,{...request,source:'unknown'}),{status:409});
  assert.equal((await s.bindTeacher(manager,request)).existing,false);assert.equal((await s.bindTeacher(manager,request)).existing,true);
  await assert.rejects(s.bindTeacher(manager,{...request,source:'local-2'}),{status:409});
  await assert.rejects(s.bindTeacher(manager,{...request,target:'binding-t2'}),{status:409});
  const again=open(pool);assert.deepEqual((await again.bindings(manager)).bindings,[{source:'local-1',target:teacher.id,active:true}]);
  await s.write(manager,{revision:1,expectedAccount:manager.id,payload:{...payload,staff:payload.staff.map(x=>({...x,name:'اسم معدّل للعرض'}))}});
  assert.deepEqual((await again.bindings(manager)).bindings,[{source:'local-1',target:teacher.id,active:true}]);
  await pool.query("UPDATE hani_sign_accounts SET active=false WHERE id='binding-t'");
  assert.equal((await again.bindings(manager)).bindings[0].active,false);
  await assert.rejects(s.bindTeacher(manager,{...request,revision:2}),{status:400});
 }finally{await pool.end()}
});
