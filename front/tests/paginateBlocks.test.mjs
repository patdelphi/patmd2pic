// 按测量结果分页的行为测试。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { paginateBlocks } from '../src/features/preview/paginateBlocks.ts'

const measure = async (blocks) => blocks.join('').length <= 5

test('保留顺序并按测量结果换页', async () => {
  assert.deepEqual(await paginateBlocks(['ab', 'cd', 'ef'], measure), [
    { blocks: ['ab', 'cd'], oversize: false },
    { blocks: ['ef'], oversize: false },
  ])
})

test('超大块独立保留并标记，空内容不生成页面', async () => {
  assert.deepEqual(await paginateBlocks([], measure), [])
  assert.deepEqual(await paginateBlocks(['abcdef', 'x'], measure), [
    { blocks: ['abcdef'], oversize: true },
    { blocks: ['x'], oversize: false },
  ])
})

test('测量期间取消时不返回过期分页', async () => {
  const controller = new AbortController()
  await assert.rejects(paginateBlocks(['a'], async () => {
    controller.abort()
    return true
  }, controller.signal), { name: 'AbortError' })
})

test('空输入在任务已取消时也抛出取消异常', async () => {
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(paginateBlocks([], measure, controller.signal), { name: 'AbortError' })
})

test('大块可拆分时按顺序保留全部内容', async () => {
  const split = async (block) => block.length > 1 ? [block.slice(0, 5), block.slice(5)] : null
  assert.deepEqual(await paginateBlocks(['ab', '123456789', 'z'], measure, undefined, split), [
    { blocks: ['ab'], oversize: false },
    { blocks: ['12345'], oversize: false },
    { blocks: ['6789', 'z'], oversize: false },
  ])
})

test('拆分失败保留原块，拆分期间取消不会发布结果', async () => {
  const controller = new AbortController()
  assert.deepEqual(await paginateBlocks(['abcdef'], measure, undefined, async () => null), [
    { blocks: ['abcdef'], oversize: true },
  ])
  await assert.rejects(paginateBlocks(['abcdef'], measure, controller.signal, async () => {
    controller.abort()
    return ['abc', 'def']
  }), { name: 'AbortError' })
})

test('当前页剩余空间优先容纳可拆分内容，再将其余内容放到续页', async () => {
  const split = async block => block.length > 1 ? [block.slice(0, Math.floor(block.length / 2)), block.slice(Math.floor(block.length / 2))] : null
  const pages = await paginateBlocks(['abc', 'defgh'], measure, undefined, split)
  assert.deepEqual(pages, [{ blocks: ['abc', 'de'], oversize: false }, { blocks: ['fgh'], oversize: false }])
})

test('剩余空间不足且内容无法拆分时，整块移到下一页', async () => {
  const pages = await paginateBlocks(['abcd', 'xyz'], measure, undefined, async () => null)
  assert.deepEqual(pages, [{ blocks: ['abcd'], oversize: false }, { blocks: ['xyz'], oversize: false }])
})

test('表格续段可以并入当前页时合并，避免半页留白和重复表头', async () => {
 const split = async block => block.rows.length>1 ? [{rows:block.rows.slice(0,Math.floor(block.rows.length/2)),continued:block.continued},{rows:block.rows.slice(Math.floor(block.rows.length/2)),continued:true}] : null
 const fits = async blocks => blocks.reduce((n,block)=>n+1+block.rows.length,0)<=4
 const merge = (left,right) => ({rows:[...left.rows,...right.rows],continued:left.continued})
 const pages=await paginateBlocks([{rows:['甲','乙','丙','丁']}],fits,undefined,split,block=>block.continued,merge)
 assert.deepEqual(pages.map(page=>page.blocks.map(block=>block.rows)),[[['甲','乙','丙']],[['丁']]])
})
