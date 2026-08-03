import Database from '@tauri-apps/plugin-sql';

// 翻译历史表的唯一 schema 定义。
//
// 以前 History 页和 TargetArea 各存了一份建表语句，两份还不一致（一份带
// IF NOT EXISTS、一份不带）。加列时改漏一处，先打开哪个窗口就决定了最终表结构，
// 而 CREATE TABLE IF NOT EXISTS 不会报错，数据会静默按旧 schema 存。
const HISTORY_TABLE_DDL =
    'CREATE TABLE IF NOT EXISTS history(id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT NOT NULL,source TEXT NOT NULL,target TEXT NOT NULL,service TEXT NOT NULL, result TEXT NOT NULL,timestamp INTEGER NOT NULL)';

let dbPromise = null;

// 打开历史库，并保证表已存在。连接和建表都只做一次 —— 原先 History 页每次翻页
// 都要重新 load 一次连接、再跑一遍 DDL。
export function getHistoryDb() {
    if (!dbPromise) {
        dbPromise = Database.load('sqlite:history.db').then(async (db) => {
            await db.execute(HISTORY_TABLE_DDL);
            return db;
        });
    }
    return dbPromise;
}

// 清空历史会 DROP 掉表，缓存的连接上表已不存在，下次取用前要重新走一遍建表。
export function resetHistoryDb() {
    dbPromise = null;
}
