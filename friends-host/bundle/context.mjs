import {AsyncLocalStorage} from 'node:async_hooks'
const active = new AsyncLocalStorage()
export const runRequest = (db,owner,fn) => active.run({db,owner},fn)
export const env = { get DB(){ return active.getStore().db } }
// A per-browser, server-issued secret replaces the original provider identity.
// Never map a nickname, room code, or a proxy header to a personal ledger.
export async function getChatGPTUser(){
  const userId=active.getStore()?.owner
  return userId ? {userId} : null
}
export const chatGPTSignInPath = ()=>''
export const chatGPTSignOutPath = ()=>''
