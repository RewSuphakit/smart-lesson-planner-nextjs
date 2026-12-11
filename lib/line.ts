/**
 * LINE Messaging API Utilities
 *
 * Handles webhook signature verification, reply/push messages,
 * and Flex Message construction for student data responses.
 */

import crypto from 'crypto';

// ==================== Types ====================

export interface LineEvent {
  type: string;
  replyToken?: string;
  source?: {
    type: string;
    userId?: string;
    groupId?: string;
    roomId?: string;
  };
  message?: {
    type: string;
    id: string;
    text?: string;
  };
  postback?: {
    data: string;
  };
}

export interface LineWebhookBody {
  destination?: string;
  events: LineEvent[];
}

interface FlexBubble {
  type: 'bubble';
  size?: string;
  header?: Record<string, unknown>;
  hero?: Record<string, unknown>;
  body: Record<string, unknown>;
  footer?: Record<string, unknown>;
  styles?: Record<string, unknown>;
}

export interface FlexCarousel {
  type: 'carousel';
  contents: FlexBubble[];
}

// ==================== Signature Verification ====================

export function verifyLineSignature(
  body: string,
  signature: string,
  channelSecret: string
): boolean {
  if (!body || !signature || !channelSecret) return false;
  const cleanSecret = channelSecret.trim().replace(/^["']|["']$/g, '');
  const hash = crypto
    .createHmac('SHA256', cleanSecret)
    .update(body)
    .digest('base64');
  return hash === signature.trim();
}

// ==================== Reply / Push Messages ====================

export async function replyMessage(
  replyToken: string,
  messages: Record<string, unknown>[],
  channelAccessToken: string
): Promise<void> {
  const cleanToken = channelAccessToken.trim().replace(/^["']|["']$/g, '');
  const response = await fetch('https://api.line.me/v2/bot/message/reply', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cleanToken}`,
    },
    body: JSON.stringify({ replyToken, messages }),
  });

  if (!response.ok) {
    const errorBody = await response.text();
    console.error('LINE reply error:', response.status, errorBody);
    throw new Error(`LINE reply failed (${response.status}): ${errorBody}`);
  }
}

export async function pushMessage(
  to: string,
  messages: Record<string, unknown>[],
  channelAccessToken: string
): Promise<void> {
  const cleanToken = channelAccessToken.trim().replace(/^["']|["']$/g, '');
  const response = await fetch('https://api.line.me/v2/bot/message/push', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cleanToken}`,
    },
    body: JSON.stringify({ to, messages }),
  });

  if (!response.ok) {
    const errorBody = await response.text();
    console.error('LINE push error:', response.status, errorBody);
  }
}

// ==================== Text Helpers ====================

export function textMessage(text: string): Record<string, unknown> {
  return { type: 'text', text };
}

// ==================== Flex Message Builders ====================

/**
 * Build a Flex Message showing attendance summary
 */
export function buildAttendanceFlexMessage(data: {
  studentName: string;
  classroomName: string;
  present: number;
  late: number;
  absent: number;
  leave: number;
  totalConverted: number;
  maxAllowed: number;
  remaining: number;
  percent: number;
  status: 'safe' | 'warning' | 'critical';
  isF: boolean;
}): Record<string, unknown> {
  const statusColor = data.status === 'safe' ? '#27ae60' : data.status === 'warning' ? '#f39c12' : '#e74c3c';
  const statusText = data.status === 'safe' ? '✅ ปลอดภัย' : data.status === 'warning' ? '⚠️ เฝ้าระวัง' : '🚨 เสี่ยงตกออก';

  const bubble: FlexBubble = {
    type: 'bubble',
    size: 'mega',
    body: {
      type: 'box',
      layout: 'vertical',
      spacing: 'md',
      contents: [
        {
          type: 'text',
          text: '📋 สถิติการเข้าเรียน',
          weight: 'bold',
          size: 'lg',
          color: '#1a1a2e',
        },
        {
          type: 'text',
          text: `${data.studentName} — ${data.classroomName}`,
          size: 'sm',
          color: '#666666',
          wrap: true,
        },
        { type: 'separator', margin: 'lg' },
        {
          type: 'box',
          layout: 'vertical',
          spacing: 'sm',
          margin: 'lg',
          contents: [
            buildStatRow('🟢 มาเรียน', `${data.present} ครั้ง`, '#27ae60'),
            buildStatRow('🟡 สาย', `${data.late} ครั้ง`, '#f39c12'),
            buildStatRow('🔴 ขาด', `${data.absent} ครั้ง`, '#e74c3c'),
            buildStatRow('🔵 ลา', `${data.leave} ครั้ง`, '#3498db'),
          ],
        },
        { type: 'separator', margin: 'lg' },
        {
          type: 'box',
          layout: 'vertical',
          spacing: 'sm',
          margin: 'lg',
          contents: [
            buildStatRow('ขาดรวม (แปลงแล้ว)', `${data.totalConverted}/${data.maxAllowed}`, '#333333'),
            buildStatRow('เหลือขาดได้อีก', `${data.remaining} ครั้ง`, data.remaining <= 2 ? '#e74c3c' : '#333333'),
            buildStatRow('อัตราเข้าเรียน', `${data.percent}%`, '#333333'),
          ],
        },
        {
          type: 'box',
          layout: 'horizontal',
          margin: 'xl',
          contents: [
            {
              type: 'text',
              text: statusText,
              weight: 'bold',
              size: 'md',
              color: statusColor,
              align: 'center',
            },
          ],
        },
      ],
    },
    styles: {
      body: { separator: false },
    },
  };

  return {
    type: 'flex',
    altText: `สถิติการเข้าเรียน: ${data.studentName}`,
    contents: bubble,
  };
}

/**
 * Build a Flex Message showing score/grade summary
 */
export function buildScoreFlexMessage(data: {
  studentName: string;
  classroomName: string;
  grade: string;
  percentage: string;
  totalScore: number;
  maxScore: number;
  scaledAssignment: number;
  maxAssignment: number;
  scaledPostTest: number;
  maxPostTest: number;
  scaledMidterm: number;
  maxMidterm: number;
  scaledFinal: number;
  maxFinal: number;
  affectiveScore: number;
  maxAffective: number;
}): Record<string, unknown> {
  const gradeColor = getGradeColor(data.grade);

  const scoreRows: Record<string, unknown>[] = [
    buildStatRow('📝 งาน', `${data.scaledAssignment}/${data.maxAssignment}`, '#333333'),
    buildStatRow('📊 ทดสอบ', `${data.scaledPostTest}/${data.maxPostTest}`, '#333333'),
  ];

  if (data.maxMidterm > 0) {
    scoreRows.push(buildStatRow('📑 กลางภาค', `${data.scaledMidterm}/${data.maxMidterm}`, '#333333'));
  }
  if (data.maxFinal > 0) {
    scoreRows.push(buildStatRow('📑 ปลายภาค', `${data.scaledFinal}/${data.maxFinal}`, '#333333'));
  }

  scoreRows.push(buildStatRow('💭 จิตพิสัย', `${data.affectiveScore.toFixed(1)}/${data.maxAffective}`, '#333333'));

  const bubble: FlexBubble = {
    type: 'bubble',
    size: 'mega',
    body: {
      type: 'box',
      layout: 'vertical',
      spacing: 'md',
      contents: [
        {
          type: 'text',
          text: '📊 สรุปคะแนน',
          weight: 'bold',
          size: 'lg',
          color: '#1a1a2e',
        },
        {
          type: 'text',
          text: `${data.studentName} — ${data.classroomName}`,
          size: 'sm',
          color: '#666666',
          wrap: true,
        },
        { type: 'separator', margin: 'lg' },
        {
          type: 'box',
          layout: 'vertical',
          margin: 'xl',
          spacing: 'none',
          contents: [
            {
              type: 'text',
              text: data.grade,
              size: '3xl',
              weight: 'bold',
              color: gradeColor,
              align: 'center',
            },
            {
              type: 'text',
              text: `${data.percentage}% (${data.totalScore}/${data.maxScore} คะแนน)`,
              size: 'sm',
              color: '#666666',
              align: 'center',
              margin: 'sm',
            },
          ],
        },
        { type: 'separator', margin: 'lg' },
        {
          type: 'box',
          layout: 'vertical',
          spacing: 'sm',
          margin: 'lg',
          contents: scoreRows,
        },
      ],
    },
    styles: {
      body: { separator: false },
    },
  };

  return {
    type: 'flex',
    altText: `สรุปคะแนน: ${data.studentName} — เกรด ${data.grade}`,
    contents: bubble,
  };
}

/**
 * Build a Flex Message for classroom selection
 */
export function buildClassroomSelectionFlex(
  studentName: string,
  classrooms: { classroomId: number; classroomName: string; teacherName: string; isPortalEnabled?: boolean }[]
): Record<string, unknown> {
  const items = classrooms.map((c) => {
    const isLocked = c.isPortalEnabled === false;
    const prefix = isLocked ? '🔒 ' : '';
    const teacherShort = c.teacherName ? ` (${c.teacherName})` : '';
    const fullTitle = `${prefix}${c.classroomName}${teacherShort}`;
    const buttonLabel = fullTitle.length > 20 ? fullTitle.substring(0, 17) + '...' : fullTitle;

    const button: Record<string, unknown> = {
      type: 'button',
      action: {
        type: 'postback',
        label: buttonLabel,
        data: `action=select_classroom&classroom_id=${c.classroomId}`,
        displayText: `เลือก ${c.classroomName}`,
      },
      style: isLocked ? 'secondary' : 'primary',
      margin: 'sm',
      height: 'sm',
    };

    if (!isLocked) {
      button.color = '#4a6cf7';
    }

    return button;
  });

  const classroomList = classrooms.map((c, idx) => {
    const isLocked = c.isPortalEnabled === false;
    const lockTag = isLocked ? ' — ปิดการเข้าดูชั่วคราว' : '';
    const lockIcon = isLocked ? '🔒 ' : '';
    return {
      type: 'text',
      text: `${idx + 1}. ${lockIcon}${c.classroomName}${c.teacherName ? ` (ผู้สอน: ${c.teacherName})` : ''}${lockTag}`,
      size: 'xs',
      color: isLocked ? '#94a3b8' : '#555555',
      wrap: true,
    };
  });

  const bubble: FlexBubble = {
    type: 'bubble',
    size: 'mega',
    body: {
      type: 'box',
      layout: 'vertical',
      spacing: 'md',
      contents: [
        {
          type: 'text',
          text: '📚 เลือกวิชาที่ต้องการดูข้อมูล',
          weight: 'bold',
          size: 'md',
          color: '#1a1a2e',
        },
        {
          type: 'text',
          text: `สวัสดี ${studentName}\nคุณมีรายวิชาในระบบดังนี้:`,
          size: 'sm',
          color: '#666666',
          wrap: true,
        },
        { type: 'separator', margin: 'sm' },
        {
          type: 'box',
          layout: 'vertical',
          spacing: 'xs',
          margin: 'sm',
          contents: classroomList,
        },
        { type: 'separator', margin: 'sm' },
        {
          type: 'text',
          text: '👇 กดปุ่มด้านล่างเพื่อเลือกวิชา:',
          size: 'xs',
          color: '#888888',
          margin: 'sm',
        },
      ],
    },
    footer: {
      type: 'box',
      layout: 'vertical',
      spacing: 'sm',
      contents: items,
    },
  };

  return {
    type: 'flex',
    altText: `เลือกวิชาสำหรับ ${studentName}`,
    contents: bubble,
  };
}

export interface MissingTaskWeek {
  lessonNumber: number;
  lessonName: string;
  missingAssignment: boolean;
  missingPostTest: boolean;
  maxAssignmentScore: number;
  maxPostTestScore: number;
}

/**
 * Build a Flex Message showing missing tasks/assignments per week
 */
export function buildMissingTasksFlexMessage(data: {
  studentName: string;
  classroomName: string;
  totalMissing: number;
  totalCompleted: number;
  weeks: MissingTaskWeek[];
}): Record<string, unknown> {
  // If no missing tasks at all!
  if (data.weeks.length === 0) {
    const successBubble: FlexBubble = {
      type: 'bubble',
      size: 'mega',
      body: {
        type: 'box',
        layout: 'vertical',
        spacing: 'md',
        contents: [
          {
            type: 'text',
            text: '🎉 ยอดเยี่ยมมาก!',
            weight: 'bold',
            size: 'xl',
            color: '#27ae60',
            align: 'center',
          },
          {
            type: 'text',
            text: 'คุณไม่มีงานค้างเลย ส่งงานครบทุกสัปดาห์แล้ว 💯',
            size: 'sm',
            color: '#333333',
            align: 'center',
            margin: 'sm',
          },
          { type: 'separator', margin: 'lg' },
          {
            type: 'box',
            layout: 'vertical',
            spacing: 'xs',
            margin: 'md',
            contents: [
              {
                type: 'text',
                text: `👤 ${data.studentName}`,
                size: 'xs',
                color: '#666666',
                align: 'center',
              },
              {
                type: 'text',
                text: `📚 ${data.classroomName}`,
                size: 'xs',
                color: '#888888',
                align: 'center',
                wrap: true,
              },
            ],
          },
        ],
      },
      styles: {
        body: { separator: false },
      },
    };

    return {
      type: 'flex',
      altText: `ไม่มีงานค้าง: ${data.studentName}`,
      contents: successBubble,
    };
  }

  // Items for each missing week (limit to 12 weeks to fit inside 1 bubble)
  const displayWeeks = data.weeks.slice(0, 12);
  const weekBoxes: Record<string, unknown>[] = [];

  for (const w of displayWeeks) {
    const tasksDetail: string[] = [];
    if (w.missingAssignment) {
      tasksDetail.push(`• 📝 ใบงาน/การบ้าน (เต็ม ${w.maxAssignmentScore} คะแนน)`);
    }
    if (w.missingPostTest) {
      tasksDetail.push(`• 📊 แบบทดสอบ (เต็ม ${w.maxPostTestScore} คะแนน)`);
    }

    weekBoxes.push({
      type: 'box',
      layout: 'vertical',
      spacing: 'xs',
      margin: 'md',
      paddingAll: 'sm',
      backgroundColor: '#fff5f5',
      cornerRadius: 'md',
      contents: [
        {
          type: 'text',
          text: `สัปดาห์ที่ ${w.lessonNumber}: ${w.lessonName || `บทเรียนที่ ${w.lessonNumber}`}`,
          weight: 'bold',
          size: 'xs',
          color: '#e74c3c',
        },
        ...tasksDetail.map((detail) => ({
          type: 'text',
          text: detail,
          size: 'xxs',
          color: '#555555',
        })),
      ],
    });
  }

  if (data.weeks.length > 12) {
    weekBoxes.push({
      type: 'text',
      text: `... และอีก ${data.weeks.length - 12} สัปดาห์`,
      size: 'xs',
      color: '#888888',
      align: 'center',
      margin: 'sm',
    });
  }

  const bubble: FlexBubble = {
    type: 'bubble',
    size: 'mega',
    body: {
      type: 'box',
      layout: 'vertical',
      spacing: 'sm',
      contents: [
        {
          type: 'text',
          text: '📝 รายการงานค้าง / ยังไม่ส่ง',
          weight: 'bold',
          size: 'md',
          color: '#1a1a2e',
        },
        {
          type: 'text',
          text: `${data.studentName} — ${data.classroomName}`,
          size: 'xs',
          color: '#666666',
          wrap: true,
        },
        { type: 'separator', margin: 'sm' },
        {
          type: 'box',
          layout: 'horizontal',
          margin: 'sm',
          contents: [
            {
              type: 'box',
              layout: 'vertical',
              flex: 1,
              contents: [
                { type: 'text', text: '🔴 ค้างส่ง', size: 'xs', color: '#e74c3c', align: 'center', weight: 'bold' },
                { type: 'text', text: `${data.totalMissing} งาน`, size: 'sm', color: '#e74c3c', align: 'center', weight: 'bold' },
              ],
            },
            {
              type: 'box',
              layout: 'vertical',
              flex: 1,
              contents: [
                { type: 'text', text: '🟢 ส่งแล้ว', size: 'xs', color: '#27ae60', align: 'center', weight: 'bold' },
                { type: 'text', text: `${data.totalCompleted} งาน`, size: 'sm', color: '#27ae60', align: 'center', weight: 'bold' },
              ],
            },
          ],
        },
        { type: 'separator', margin: 'sm' },
        ...weekBoxes,
        {
          type: 'text',
          text: '💡 ติดต่อครูผู้สอนเพื่อส่งงานหรือสอบแก้ตัวย้อนหลัง',
          size: 'xxs',
          color: '#888888',
          align: 'center',
          margin: 'md',
        },
      ],
    },
    styles: {
      body: { separator: false },
    },
  };

  return {
    type: 'flex',
    altText: `งานค้าง: ${data.studentName} (${data.totalMissing} รายการ)`,
    contents: bubble,
  };
}

/**
 * Build welcome / help message
 */
export function buildHelpMessage(): Record<string, unknown> {
  const bubble: FlexBubble = {
    type: 'bubble',
    size: 'mega',
    body: {
      type: 'box',
      layout: 'vertical',
      spacing: 'lg',
      contents: [
        {
          type: 'text',
          text: '📖 วิธีใช้งาน',
          weight: 'bold',
          size: 'xl',
          color: '#1a1a2e',
        },
        { type: 'separator' },
        {
          type: 'box',
          layout: 'vertical',
          spacing: 'md',
          margin: 'lg',
          contents: [
            {
              type: 'text',
              text: '🔗 ผูกบัญชี',
              weight: 'bold',
              size: 'md',
              color: '#4a6cf7',
            },
            {
              type: 'text',
              text: 'พิมพ์ "ผูก <รหัส> <ชื่อ/นามสกุล>"\nตัวอย่าง: ผูก 65001 สมชาย',
              size: 'sm',
              color: '#555555',
              wrap: true,
            },
            { type: 'separator', margin: 'md' },
            {
              type: 'text',
              text: '📊 ดูคะแนน',
              weight: 'bold',
              size: 'md',
              color: '#27ae60',
            },
            {
              type: 'text',
              text: 'พิมพ์ "คะแนน" หรือ "เกรด"',
              size: 'sm',
              color: '#555555',
              wrap: true,
            },
            { type: 'separator', margin: 'md' },
            {
              type: 'text',
              text: '📋 ดูการเข้าเรียน',
              weight: 'bold',
              size: 'md',
              color: '#e74c3c',
            },
            {
              type: 'text',
              text: 'พิมพ์ "เข้าเรียน" "ขาด" "สาย" หรือ "ลา"',
              size: 'sm',
              color: '#555555',
              wrap: true,
            },
            { type: 'separator', margin: 'md' },
            {
              type: 'text',
              text: '📝 เช็คงานค้าง',
              weight: 'bold',
              size: 'md',
              color: '#9b59b6',
            },
            {
              type: 'text',
              text: 'พิมพ์ "งานค้าง" "งานที่ขาด" หรือ "การบ้าน"',
              size: 'sm',
              color: '#555555',
              wrap: true,
            },
            { type: 'separator', margin: 'md' },
            {
              type: 'text',
              text: '🔄 เปลี่ยนวิชา',
              weight: 'bold',
              size: 'md',
              color: '#f39c12',
            },
            {
              type: 'text',
              text: 'พิมพ์ "เปลี่ยนวิชา"',
              size: 'sm',
              color: '#555555',
              wrap: true,
            },
            { type: 'separator', margin: 'md' },
            {
              type: 'text',
              text: '📊 ตรวจสอบสิทธิ์ประจำวัน',
              weight: 'bold',
              size: 'md',
              color: '#16a085',
            },
            {
              type: 'text',
              text: 'พิมพ์ "โควต้า" หรือ "สิทธิ์"\n(ระบบจำกัดการเช็คข้อมูลประเภทละ 1 ครั้ง/วัน เพื่อป้องกันการเช็คซ้ำซ้อน)',
              size: 'sm',
              color: '#555555',
              wrap: true,
            },
            { type: 'separator', margin: 'md' },
            {
              type: 'text',
              text: '❌ ลบ / ยกเลิกผูกบัญชี',
              weight: 'bold',
              size: 'md',
              color: '#95a5a6',
            },
            {
              type: 'text',
              text: 'พิมพ์ "ลบ" หรือ "ยกเลิก"',
              size: 'sm',
              color: '#555555',
              wrap: true,
            },
          ],
        },
      ],
    },
  };

  return {
    type: 'flex',
    altText: 'วิธีใช้งาน LINE Bot',
    contents: bubble,
  };
}

// ==================== Private Helpers ====================

function buildStatRow(label: string, value: string, color: string): Record<string, unknown> {
  // Normalize 3-digit hex like #333 to #333333 (LINE Flex strictly requires 6 or 8 digits)
  const normalizedColor =
    color.length === 4 && color.startsWith('#')
      ? `#${color[1]}${color[1]}${color[2]}${color[2]}${color[3]}${color[3]}`
      : color;

  return {
    type: 'box',
    layout: 'horizontal',
    contents: [
      {
        type: 'text',
        text: label,
        size: 'sm',
        color: '#555555',
        flex: 5,
      },
      {
        type: 'text',
        text: value,
        size: 'sm',
        color: normalizedColor,
        align: 'end',
        weight: 'bold',
        flex: 4,
      },
    ],
  };
}

function getGradeColor(grade: string): string {
  if (grade === '4') return '#27ae60';
  if (grade === '3.5' || grade === '3') return '#2ecc71';
  if (grade === '2.5' || grade === '2') return '#f39c12';
  if (grade === '1.5' || grade === '1') return '#e67e22';
  if (grade === '0') return '#e74c3c';
  // Special grades (ข.ร., ข.ส., ม.ส.)
  return '#e74c3c';
}
