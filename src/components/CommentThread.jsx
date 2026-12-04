import { useState } from 'react'
import { Button, Input, Tag } from 'antd'
import { SendOutlined, MessageOutlined } from '@ant-design/icons'
import { useData } from '../store/AppDataContext'
import { api } from '../api/client'
import { RoleAvatar } from './Common'
import { formatTime, ROLE_LABELS } from '../data/constants'

const KIND_META = {
  note: { label: '意见', color: 'default' },
  review: { label: '审核', color: 'blue' },
  approve: { label: '通过', color: 'success' },
  reject: { label: '退回', color: 'error' },
}

export default function CommentThread({ versionId, comments, placeholder = '填写审核意见或沟通说明…', allowPost = true, kind = 'note' }) {
  const { userById, user, run } = useData()
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)

  const submit = async () => {
    const content = text.trim()
    if (!content) return
    setSending(true)
    try {
      await run(() => api.addComment(versionId, { content, kind }), '意见已发布')
      setText('')
    } finally {
      setSending(false)
    }
  }

  return (
    <div>
      {comments.length === 0 && (
        <div className="empty-wrap" style={{ padding: '28px 16px' }}>
          <MessageOutlined style={{ fontSize: 30, color: 'var(--text-3)' }} />
          <div className="text-muted" style={{ marginTop: 8, fontSize: 13 }}>暂无审核意见，审核意见将挂在该方案版本上</div>
        </div>
      )}
      {comments.map((c) => {
        const author = userById(c.authorId)
        const km = KIND_META[c.kind] || KIND_META.note
        return (
          <div className="comment-item" key={c.id}>
            <RoleAvatar user={author} size={36} />
            <div className="comment-bubble">
              <div className="comment-meta">
                <span className="comment-name">{author?.name || c.authorId}</span>
                <span className="text-faint" style={{ fontSize: 11.5 }}>
                  {author ? `${ROLE_LABELS[author.role]}${author.role === 'supplier' ? ` · ${author.org}` : ''}` : ''}
                </span>
                <Tag color={km.color} style={{ marginInlineEnd: 0 }}>{km.label}</Tag>
                <span className="comment-time">{formatTime(c.createdAt)}</span>
              </div>
              <div className="comment-body">{c.content}</div>
            </div>
          </div>
        )
      })}
      {allowPost && (
        <div style={{ marginTop: 14, display: 'flex', gap: 10, alignItems: 'flex-start' }}>
          <RoleAvatar user={user} size={36} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <Input.TextArea
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={placeholder}
              rows={2}
              maxLength={500}
              showCount
              onPressEnter={(e) => { if (e.ctrlKey || e.metaKey) submit() }}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
              <span className="text-faint" style={{ fontSize: 11.5 }}>Ctrl/⌘ + Enter 快速发布</span>
              <Button type="primary" icon={<SendOutlined />} loading={sending} onClick={submit} disabled={!text.trim()}>
                发布意见
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
