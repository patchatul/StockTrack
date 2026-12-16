import { beforeEach, describe, expect, it } from 'vitest'

// Minimal localStorage for the node test environment
const mem = new Map<string, string>()
globalThis.localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, String(v)),
  removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(),
  key: (i: number) => [...mem.keys()][i] ?? null,
  get length() {
    return mem.size
  },
} as Storage

const { registerUser, verifyUser, changePassword, deleteAccount } = await import('./localAuth')
const PW = 'correct horse battery'

describe('localAuth', () => {
  beforeEach(() => mem.clear())

  it('never stores the password, only a salted hash', async () => {
    await registerUser('Jane@Example.com ', PW)
    const everything = [...mem.values()].join('\n')
    expect(everything).not.toContain(PW)
    expect(everything).not.toContain(btoa(PW))
    const rec = JSON.parse(mem.get('stocktrack:users:v1')!)['jane@example.com']
    expect(rec.iterations).toBe(600_000)
    expect(rec.salt).toHaveLength(24)
    expect(rec.hash).toHaveLength(44)
  })

  it('same password gives different hashes for different accounts (salted)', async () => {
    await registerUser('a@x.com', PW)
    await registerUser('b@x.com', PW)
    const u = JSON.parse(mem.get('stocktrack:users:v1')!)
    expect(u['a@x.com'].hash).not.toBe(u['b@x.com'].hash)
  })

  it('accepts the right password and rejects wrong ones with one generic message', async () => {
    const u = await registerUser('a@x.com', PW)
    await expect(verifyUser('A@X.com', PW)).resolves.toEqual(u)
    await expect(verifyUser('a@x.com', 'nope nope nope')).rejects.toThrow('Email or password is incorrect.')
    await expect(verifyUser('nobody@x.com', PW)).rejects.toThrow('Email or password is incorrect.')
  })

  it('locks the account after 5 failed attempts', async () => {
    await registerUser('a@x.com', PW)
    for (let i = 0; i < 5; i++) await expect(verifyUser('a@x.com', 'wrong password!')).rejects.toThrow()
    await expect(verifyUser('a@x.com', PW)).rejects.toThrow(/Too many failed attempts/)
  }, 30_000)

  it('changes the password and deletes the account with its data', async () => {
    const u = await registerUser('a@x.com', PW)
    mem.set(`stocktrack:db:v1:${u.id}`, '{}')
    await changePassword('a@x.com', PW, 'a brand new password')
    await expect(verifyUser('a@x.com', PW)).rejects.toThrow()
    await deleteAccount('a@x.com', 'a brand new password')
    expect(mem.has(`stocktrack:db:v1:${u.id}`)).toBe(false)
    await expect(verifyUser('a@x.com', 'a brand new password')).rejects.toThrow()
  }, 30_000)
})
