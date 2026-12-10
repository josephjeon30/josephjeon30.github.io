// Remove the previous build's hashed files so they do not pile up in the repository.
import { rmSync } from 'node:fs'
import { resolve } from 'node:path'

rmSync(resolve(import.meta.dirname, '../../assets'), { recursive: true, force: true })
