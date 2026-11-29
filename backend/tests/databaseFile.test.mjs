// 数据文件初始化和更新必须保护已有内容。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ensureDatabaseFile, commitDatabaseFile } from '../src/databaseFile.js'

const fail = (code) => Object.assign(new Error(code), { code })

test('只有文件不存在才初始化，其他读取异常不能触发写入', async () => {
  let writes = 0
  const io = { readFile: async () => { throw fail('EACCES') }, writeFile: async () => { writes++ } }
  await assert.rejects(ensureDatabaseFile('db.json', '{}', io), { code: 'EACCES' })
  assert.equal(writes, 0)
  io.readFile = async () => { throw fail('ENOENT') }
  await ensureDatabaseFile('db.json', '{}', io)
  assert.equal(writes, 1)
})

test('其他进程抢先创建时不能覆盖已有文件', async () => {
  const io = { readFile: async () => { throw fail('ENOENT') }, writeFile: async (_p, _s, options) => {
    assert.equal(options.flag, 'wx')
    throw fail('EEXIST')
  } }
  await ensureDatabaseFile('db.json', '{}', io)
})

test('写入或重命名失败时保留原始数据文件', async () => {
  for (const failure of ['write', 'rename']) {
    const files = new Map([['db.json', '旧数据']])
    const io = {
      writeFile: async (path, content) => { if (failure === 'write') throw fail('EIO'); files.set(path, content) },
      rename: async (source, target) => { if (failure === 'rename') throw fail('EIO'); files.set(target, files.get(source)) },
    }
    await assert.rejects(commitDatabaseFile('db.json', '新数据', io, () => 'test'), { code: 'EIO' })
    assert.equal(files.get('db.json'), '旧数据')
  }
})

test('写入成功后才替换数据文件', async () => {
  const events = []
  const io = {
    writeFile: async (path, content, options) => { events.push(['write', path, content, options.flag]) },
    rename: async (source, target) => { events.push(['rename', source, target]) },
  }
  await commitDatabaseFile('db.json', '新数据', io, () => 'id')
  assert.deepEqual(events, [['write', 'db.json.id.tmp', '新数据', 'wx'], ['rename', 'db.json.id.tmp', 'db.json']])
})
