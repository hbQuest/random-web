const MAX_BYTES = 2 * 1024 * 1024; // máy chủ chặn ảnh > 2 MB

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Chỉ hỗ trợ POST' });

  const { GITHUB_TOKEN, GITHUB_REPO, GITHUB_BRANCH = 'main', UPLOAD_PASSWORD } = process.env;
  if (!GITHUB_TOKEN || !GITHUB_REPO || !UPLOAD_PASSWORD) {
    return res.status(500).json({ error: 'Chưa cài biến môi trường trên Vercel' });
  }

  const { password, image, caption = '' } = req.body || {};
  if (password !== UPLOAD_PASSWORD) return res.status(401).json({ error: 'sai mật khẩu' });

  const m = /^data:image\/jpeg;base64,(.+)$/.exec(image || '');
  if (!m) return res.status(400).json({ error: 'ảnh không hợp lệ' });

  const bytes = Buffer.byteLength(m[1], 'base64');
  if (bytes > MAX_BYTES) {
    return res.status(413).json({ error: `ảnh nặng ${(bytes / 1048576).toFixed(1)} MB, vượt mức 2 MB` });
  }

  const path = `images/gallery/anh-${Date.now()}.jpg`;
  const api = `https://api.github.com/repos/${GITHUB_REPO}/contents/`;
  const headers = {
    Authorization: `Bearer ${GITHUB_TOKEN}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'random-web-upload'
  };

  // 1. Lưu ảnh vào images/gallery
  let r = await fetch(api + path, {
    method: 'PUT', headers,
    body: JSON.stringify({ message: `Thêm ảnh ${path}`, content: m[1], branch: GITHUB_BRANCH })
  });
  if (!r.ok) return res.status(502).json({ error: 'GitHub từ chối lưu ảnh (' + r.status + ')' });

  // 2. Thêm ảnh vào photos.json
  r = await fetch(api + 'photos.json?ref=' + GITHUB_BRANCH, { headers });
  if (!r.ok) return res.status(502).json({ error: 'Không đọc được photos.json (' + r.status + ')' });
  const file = await r.json();
  const list = JSON.parse(Buffer.from(file.content, 'base64').toString('utf8'));
  list.push({ file: path, caption: String(caption).slice(0, 80) });

  r = await fetch(api + 'photos.json', {
    method: 'PUT', headers,
    body: JSON.stringify({
      message: 'Cập nhật photos.json',
      content: Buffer.from(JSON.stringify(list, null, 2) + '\n').toString('base64'),
      sha: file.sha,
      branch: GITHUB_BRANCH
    })
  });
  if (!r.ok) return res.status(502).json({ error: 'Không cập nhật được photos.json (' + r.status + ')' });

  return res.status(200).json({ ok: true, file: path });
};