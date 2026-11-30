// 验证外部标签页更新后，不允许使用过期草稿覆盖。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createDraftGuard } from '../src/state/draftGuard.ts'

test('外部写入之后拒绝过期写入，原内容保持不变',()=>{
 let value='旧内容';const storage={getItem:key=>key==='draft'?value:null,setItem:(_key,v)=>{value=v},removeItem:()=>{value=null}}
 const first=createDraftGuard(storage,'draft'),second=createDraftGuard(storage,'draft')
 first.write('新正文');assert.throws(()=>second.write('旧正文'),/其他标签页/);assert.equal(value,'新正文')
 assert.throws(()=>second.remove(),/其他标签页/);assert.equal(value,'新正文')
})

test('工作区恢复中禁止写入其他受保护数据',()=>{
 const values=new Map([['draft','原文']]);const storage={getItem:key=>values.get(key)??null,setItem:(key,v)=>values.set(key,v),removeItem:key=>values.delete(key)}
 const guard=createDraftGuard(storage,'draft');values.set('md2card_workspace_recovery_v1','{}')
 assert.throws(()=>guard.write('新文'),/工作区正在恢复/);assert.equal(values.get('draft'),'原文')
})
