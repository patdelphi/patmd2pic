// 保护工作区数据文件的初始化与替换，避免异常时清空现有数据。
import * as fs from 'node:fs/promises'
import { randomUUID } from 'node:crypto'

export async function ensureDatabaseFile(path, initial, io = fs) {
  try {
    await io.readFile(path, 'utf8')
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
    try {
      await io.writeFile(path, initial, { encoding: 'utf8', flag: 'wx' })
    } catch (createError) {
      if (createError?.code !== 'EEXIST') throw createError
    }
  }
}

export async function commitDatabaseFile(path, content, io = fs, makeId = randomUUID) {
  // 同目录临时文件写入成功后才替换目标；失败时保留临时文件供排查。
  const temporary = `${path}.${makeId()}.tmp`
  await io.writeFile(temporary, content, { encoding: 'utf8', flag: 'wx' })
  await io.rename(temporary, path)
}
