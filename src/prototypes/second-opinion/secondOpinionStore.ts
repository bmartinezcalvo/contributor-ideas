import { ref } from 'vue'
import type { EditorComment } from '@/components/visual-editor/secondOpinion'

/**
 * Second opinions, both ways, kept for this visit (prototype only: in
 * production they'd live on the wiki):
 * - `sent`: you asked someone to look at your edit before publishing it.
 * - `received`: someone asked you to look at theirs.
 * The Contributions page lists them; the review page reads and answers them.
 */

/** A comment on words in the article (shown in the editor), with its replies. */
export interface ReviewComment extends EditorComment {
  /** Shared-link page only: which changed block (paragraph) it's about. */
  block?: number
}

export interface SecondOpinionReview {
  verdict: 'good' | 'changes'
  /** A note for the whole edit, besides the comments on paragraphs. */
  note: string
  comments: ReviewComment[]
  at: string
}

export interface SecondOpinionRequest {
  id: string
  direction: 'sent' | 'received'
  article: string
  section?: string
  /** Who made the edit. */
  author: string
  /** Who was asked: a name, or how the author described them ("your mentor, …"). */
  reviewer: string
  /** The reviewer's name on its own, for avatars and short copy. */
  reviewerName: string
  summary: string
  message: string
  blocks: { before: string; after: string }[]
  createdAt: string
  status: 'waiting' | 'reviewed' | 'published'
  review?: SecondOpinionReview
}

export const MENTOR_NAME = 'Samwalton9'

const minutesAgo = (n: number) => new Date(Date.now() - n * 60000).toISOString()

/** Examples so every state shows before you've asked anyone. */
function seed(): SecondOpinionRequest[] {
  return [
    {
      id: 'seed-received',
      direction: 'received',
      article: 'Matadero Madrid',
      section: 'Visiting',
      author: 'Emily Carter',
      reviewer: 'you',
      reviewerName: 'you',
      summary: 'New section: Visiting',
      message: 'This is the first section I’ve written. Could you check it reads like an encyclopedia and not like a travel guide?',
      blocks: [
        {
          before: '',
          section: 'Facilities',
          newSection: 'Visiting',
          after: [
            'Matadero Madrid is open to the public from Tuesday to Sunday. Entry to the grounds and to most exhibitions is free, although some performances and workshops require a ticket. The centre is next to the Madrid Río park and can be reached by Metro from Legazpi station, a short walk from the main entrance.',
            'The centre hosts events throughout the year, including theatre at the Naves del Español, film screenings at the Cineteca and talks at La Casa del Lector. In summer, the Plaza Matadero is used for open-air concerts and for part of the Veranos de la Villa festival.',
            'Many visitors consider Matadero to be the best cultural space in Madrid. Its industrial buildings were restored in stages from 2006, and you can easily spend a whole afternoon walking between the naves, which are some of the most interesting examples of neo-Mudéjar architecture in the city.',
          ].join('\n\n'),
        },
      ],
      createdAt: minutesAgo(45),
      status: 'waiting',
    },
    {
      id: 'seed-waiting',
      direction: 'sent',
      article: 'Retiro Park',
      section: 'Features',
      author: 'Lucía Reads',
      reviewer: `your mentor, ${MENTOR_NAME}`,
      reviewerName: MENTOR_NAME,
      summary: 'Added a paragraph about the Crystal Palace',
      message: 'Is this written clearly? It is my first edit.',
      blocks: [
        {
          before: '',
          section: 'Features',
          after:
            'The Crystal Palace, a glass and iron pavilion built in 1887 for the Philippine Islands Exhibition, reopened in 2024 after a two-year restoration. It is now managed by the Museo Reina Sofía, which uses it for contemporary art installations. Entry is free, and the palace is open every day except when an installation is being set up.',
        },
      ],
      createdAt: minutesAgo(120),
      status: 'reviewed',
      review: {
        verdict: 'changes',
        note: 'Thanks for asking! This is a good addition. One small thing before you publish.',
        comments: [
          {
            id: 'c-retiro',
            author: MENTOR_NAME,
            quote: 'reopened in 2024 after a two-year restoration',
            text: 'Could you add a source for the restoration dates? The museum’s announcement or a news article is enough.',
            replies: [],
          },
        ],
        at: minutesAgo(40),
      },
    },
    {
      id: 'seed-reviewed',
      direction: 'sent',
      article: 'Plaza Mayor, Madrid',
      section: 'Christmas market',
      author: 'Lucía Reads',
      reviewer: `your mentor, ${MENTOR_NAME}`,
      reviewerName: MENTOR_NAME,
      summary: 'Added the Christmas market',
      message: 'Is my source good enough?',
      blocks: [
        {
          before: 'The square hosts events throughout the year.',
          after:
            'The square hosts events throughout the year. Every December it holds the most famous Christmas market in Spain.',
        },
      ],
      createdAt: minutesAgo(60 * 26),
      status: 'reviewed',
      review: {
        verdict: 'changes',
        note: 'Nice addition, nearly there. One small change and it’s ready.',
        comments: [
          {
            id: 'c1',
            author: MENTOR_NAME,
            quote: 'the most famous Christmas market in Spain',
            text: '“Most famous” is hard to prove. Something like “a Christmas market, held since the 19th century” keeps it neutral. Add the source you mentioned at the end of the sentence.',
            replies: [],
          },
        ],
        at: minutesAgo(60 * 20),
      },
    },
  ]
}

/**
 * In memory only: moving around the prototype keeps what you did, and a reload
 * starts again from the examples (so the review to do is back in Contributions).
 */
export const secondOpinions = ref<SecondOpinionRequest[]>(seed())
try {
  // Older versions of this prototype kept them in the browser.
  localStorage.removeItem('protowiki:second-opinions:v1')
} catch {
  /* storage unavailable */
}

export function findRequest(id: string): SecondOpinionRequest | undefined {
  return secondOpinions.value.find((r) => r.id === id)
}

function update(id: string, patch: Partial<SecondOpinionRequest>) {
  secondOpinions.value = secondOpinions.value.map((r) => (r.id === id ? { ...r, ...patch } : r))
}

export function addSentRequest(
  r: Omit<SecondOpinionRequest, 'id' | 'direction' | 'createdAt' | 'status'>,
): SecondOpinionRequest {
  const request: SecondOpinionRequest = {
    ...r,
    id: `so-${Date.now().toString(36)}`,
    direction: 'sent',
    createdAt: new Date().toISOString(),
    status: 'waiting',
  }
  secondOpinions.value = [request, ...secondOpinions.value]
  return request
}

export function sendReview(id: string, review: Omit<SecondOpinionReview, 'at'>) {
  update(id, { status: 'reviewed', review: { ...review, at: new Date().toISOString() } })
}

/** Comments and replies changed in the editor. */
export function saveComments(id: string, comments: ReviewComment[]) {
  const r = findRequest(id)
  if (!r?.review) return
  update(id, { review: { ...r.review, comments: JSON.parse(JSON.stringify(comments)) } })
}

export function markPublished(id: string) {
  update(id, { status: 'published' })
}

/**
 * Prototype only: the person you asked answers, so the "reviewed" state can be
 * tried without a second account.
 */
export function simulateReply(id: string) {
  const r = findRequest(id)
  if (!r) return
  const b = r.blocks[0] ?? { before: '', after: '' }
  const added = b.before && b.after.startsWith(b.before) ? b.after.slice(b.before.length) : b.after
  // The first sentence they added: what the comment is about.
  const quote = (added.trim().match(/^[^.!?]+/)?.[0] ?? added).trim()
  sendReview(id, {
    verdict: 'changes',
    note: 'Thanks for asking! This is a good addition. One small thing before you publish.',
    comments: [
      {
        id: `c-${Date.now().toString(36)}`,
        author: r.reviewerName,
        quote,
        text: 'Could you add a source for this? A news article or the official website is enough.',
        replies: [],
      },
    ],
  })
}

/** Initials avatar: first letter of the name. */
export const initial = (name: string) => (name.trim()[0] ?? '?').toUpperCase()
