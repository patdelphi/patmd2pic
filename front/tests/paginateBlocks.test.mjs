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
