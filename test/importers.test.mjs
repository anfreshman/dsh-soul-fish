import test from 'node:test'
import assert from 'node:assert/strict'

import {
  parseImportPayload,
  fetchBilibiliFavlist,
  fetchGithubStars,
} from '../lib/importers.js'

test('parseImportPayload parses Netscape Browser Bookmarks HTML with folder hierarchy', () => {
  const html = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
  <DL><p>
    <DT><H3>AI与架构</H3>
    <DL><p>
      <DT><A HREF="https://github.com/deepseek-ai/deepseek-harness" ADD_DATE="1730000000">DeepSeek Harness</A>
      <DT><A HREF="https://www.zhihu.com/question/999?token=secret123" ADD_DATE="1730003600">大模型记忆系统怎么设计</A>
    </DL><p>
  </DL><p>`

  const res = parseImportPayload({ content: html, filename: 'bookmarks.html' })
  assert.equal(res.ok, true)
  assert.equal(res.format, 'bookmarks_html')
  assert.equal(res.items.length, 2)
  assert.equal(res.items[0].platform, 'github')
  assert.equal(res.items[0].folder, 'AI与架构')
  assert.equal(res.items[1].platform, 'zhihu')
  assert.ok(!res.items[1].url.includes('secret123'))
})

test('parseImportPayload parses Xiaohongshu, Bilibili, Douyin, Zhihu, and Spotify JSON exports', () => {
  const xhsJson = JSON.stringify({
    notes: [
      { note_id: 'xhs01', display_title: '空气炸锅烤鸡翅配方', nickname: '阿厨', tag_list: ['美食', '菜谱'] },
    ],
  })
  const rXhs = parseImportPayload({ content: xhsJson, filename: 'xhs.json' })
  assert.equal(rXhs.ok, true)
  assert.equal(rXhs.items[0].platform, 'xiaohongshu')
  assert.equal(rXhs.items[0].title, '空气炸锅烤鸡翅配方')

  const biliJson = JSON.stringify({
    data: {
      medias: [
        { bvid: 'BV1xx411c7mD', title: 'Rust 异步编程实战', upper: { name: '极客UP' }, fav_time: 1731000000 },
      ],
    },
  })
  const rBili = parseImportPayload({ content: biliJson })
  assert.equal(rBili.items[0].platform, 'bilibili')
  assert.ok(rBili.items[0].url.includes('BV1xx411c7mD'))

  const douyinJson = JSON.stringify({
    Activity: {
      'Favorite Videos': {
        FavoriteVideoList: [
          { Date: '2026-10-01 01:20:00', Link: 'https://www.douyin.com/video/73001', desc: '凌晨夜市铁板鱿鱼' },
        ],
      },
    },
  })
  const rDy = parseImportPayload({ content: douyinJson })
  assert.equal(rDy.items[0].platform, 'douyin')
  assert.equal(rDy.items[0].title, '凌晨夜市铁板鱿鱼')

  const spotifyJson = JSON.stringify([
    { artistName: 'Nujabes', trackName: 'Feather', endTime: '2026-11-01 23:10' },
  ])
  const rSp = parseImportPayload({ content: spotifyJson })
  assert.equal(rSp.items[0].platform, 'spotify')
  assert.ok(rSp.items[0].title.includes('Feather'))
})

test('parseImportPayload parses CSV and mobile app share texts (小红书/抖音/快手口令)', () => {
  const csv = '标题,链接,平台,标签\n量化ETF动量笔记,https://www.zhihu.com/p/123,知乎,"量化,理财"\n减脂餐便当合集,https://www.xiaohongshu.com/explore/abc,小红书,美食'
  const rCsv = parseImportPayload({ content: csv, filename: 'export.csv' })
  assert.equal(rCsv.items.length, 2)
  assert.equal(rCsv.items[0].platform, 'zhihu')
  assert.equal(rCsv.items[1].platform, 'xiaohongshu')

  const shareLines = [
    '7.25 复制打开抖音，看看【深夜拉面探店】一碗豚骨汤熬足12小时 https://v.douyin.com/iYxxxx/',
    '- [Godot 4 桌面挂机小游戏教程](https://www.bilibili.com/video/BV1godot) — 极低内存占用',
  ].join('\n')
  const rTxt = parseImportPayload({ content: shareLines })
  assert.equal(rTxt.items.length, 2)
  assert.equal(rTxt.items[0].platform, 'douyin')
  assert.equal(rTxt.items[1].platform, 'bilibili')
})

test('fetchBilibiliFavlist and fetchGithubStars work cleanly with injected fetch', async () => {
  const fakeFetch = async (url) => {
    if (String(url).includes('api.bilibili.com')) {
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            code: 0,
            data: {
              info: { title: '我的硬核学习夹' },
              has_more: false,
              medias: [
                { bvid: 'BV1test99', title: '深入理解 SQLite FTS5', intro: '数据库全文检索教程', upper: { name: 'DB老哥' }, fav_time: 1732000000 },
              ],
            },
          }
        },
      }
    }
    if (String(url).includes('api.github.com')) {
      return {
        ok: true,
        status: 200,
        async json() {
          return [
            {
              starred_at: '2026-11-10T10:00:00Z',
              repo: {
                id: 42,
                full_name: 'deepseek-ai/cordis',
                description: 'Composable plugin framework',
                html_url: 'https://github.com/deepseek-ai/cordis',
                language: 'TypeScript',
                topics: ['plugin', 'agent'],
                owner: { login: 'deepseek-ai' },
              },
            },
          ]
        },
      }
    }
    throw new Error('unexpected url')
  }

  const bili = await fetchBilibiliFavlist({
    mediaIdOrUrl: 'https://space.bilibili.com/123/favlist?fid=987654',
    fetchImpl: fakeFetch,
  })
  assert.equal(bili.ok, true)
  assert.equal(bili.folderTitle, '我的硬核学习夹')
  assert.equal(bili.items.length, 1)

  const gh = await fetchGithubStars({ username: 'octocat', fetchImpl: fakeFetch })
  assert.equal(gh.ok, true)
  assert.equal(gh.items.length, 1)
  assert.equal(gh.items[0].platform, 'github')
})
