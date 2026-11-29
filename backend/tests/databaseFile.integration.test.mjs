// 在独立临时目录验证真实文件系统上的数据库初始化与替换。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ensureDatabaseFile, commitDatabaseFile } from '../src/databaseFile.js'

test('真实文件系统中保留原文件并原位替换', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'md2card-db-test-'))
  const path = join(folder, 'db.json')
  await ensureDatabaseFile(path, '{"draft":"初始"}')
  assert.equal(JSON.parse(await readFile(path, 'utf8')).draft, '初始')
  await writeFile(path, '破损但需保留', 'utf8')
  await ensureDatabaseFile(path, '{"draft":"不应覆盖"}')
  assert.equal(await readFile(path, 'utf8'), '破损但需保留')
  await commitDatabaseFile(path, '{"draft":"新值"}')
  assert.equal(JSON.parse(await readFile(path, 'utf8')).draft, '新值')
  assert.deepEqual(await readdir(folder), ['db.json'])
})
