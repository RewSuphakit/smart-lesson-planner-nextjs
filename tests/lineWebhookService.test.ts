import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  mockPrisma,
  mockReplyMessage,
  mockCheckBindRateLimit,
  mockCheckRateLimitAsync,
  mockRecordSuccessfulQueryAsync,
  mockRecordUserActivity,
} = vi.hoisted(() => {
  const mockPrisma = {
    lineChannelConfig: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      upsert: vi.fn(),
    },
    lineBinding: {
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      deleteMany: vi.fn(),
    },
    student: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    classroom: {
      findUnique: vi.fn(),
    },
    scoreStructure: {
      findMany: vi.fn(),
    },
    studentScore: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    attendance: {
      findMany: vi.fn(),
    },
    gradeCriteria: {
      findMany: vi.fn(),
    },
    weeklySchedule: {
      findMany: vi.fn(),
    },
  };

  return {
    mockPrisma,
    mockReplyMessage: vi.fn(async () => undefined),
    mockCheckBindRateLimit: vi.fn(() => ({ allowed: true })),
    mockCheckRateLimitAsync: vi.fn(async () => ({ allowed: true, categoryLabel: 'คะแนน' })),
    mockRecordSuccessfulQueryAsync: vi.fn(async () => undefined),
    mockRecordUserActivity: vi.fn(),
  };
});

vi.mock('@/lib/prisma', () => ({
  default: mockPrisma,
}));

vi.mock('@/lib/line', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/line')>();
  return {
    ...actual,
    replyMessage: mockReplyMessage,
  };
});

vi.mock('@/lib/lineRateLimit', () => ({
  checkBindRateLimit: mockCheckBindRateLimit,
  checkRateLimitAsync: mockCheckRateLimitAsync,
  recordSuccessfulQueryAsync: mockRecordSuccessfulQueryAsync,
  recordUserActivity: mockRecordUserActivity,
  getDailyQuotaStatusAsync: vi.fn(async () => 'Quota OK'),
}));

import {
  processLineEvent,
  processLineWebhookEvents,
} from '@/lib/line/webhookService';
import type { LineEvent } from '@/lib/line';

describe('lineWebhookService', () => {
  const ACCESS_TOKEN = 'test-access-token';
  const TEACHER_ID = 1;

  beforeEach(() => {
    vi.clearAllMocks();
    mockCheckBindRateLimit.mockReturnValue({ allowed: true });
    mockCheckRateLimitAsync.mockResolvedValue({ allowed: true, categoryLabel: 'คะแนน' });
  });

  it('replies with help flex message on follow event', async () => {
    const event: LineEvent = {
      type: 'follow',
      replyToken: 'reply-follow-1',
      source: { type: 'user', userId: 'U123' },
    };

    await processLineEvent(event, ACCESS_TOKEN, TEACHER_ID);

    expect(mockReplyMessage).toHaveBeenCalledTimes(1);
    expect(mockReplyMessage).toHaveBeenCalledWith(
      'reply-follow-1',
      [expect.objectContaining({ type: 'flex' })],
      ACCESS_TOKEN
    );
  });

  it('replies with PDPA guidance when bind command lacks student name', async () => {
    const event: LineEvent = {
      type: 'message',
      replyToken: 'reply-bind-1',
      source: { type: 'user', userId: 'U123' },
      message: { type: 'text', id: 'm1', text: 'ผูก 65001' },
    };

    await processLineEvent(event, ACCESS_TOKEN, TEACHER_ID);

    expect(mockRecordUserActivity).toHaveBeenCalledWith('U123');
    expect(mockReplyMessage).toHaveBeenCalledWith(
      'reply-bind-1',
      [expect.objectContaining({ type: 'text', text: expect.stringContaining('PDPA') })],
      ACCESS_TOKEN
    );
    expect(mockPrisma.lineBinding.create).not.toHaveBeenCalled();
  });

  it('binds LINE user to verified student and single classroom', async () => {
    mockPrisma.student.findMany.mockResolvedValueOnce([
      {
        id: 10,
        name: 'นายสมชาย ใจดี',
        studentCode: '65001',
        classroomId: 5,
        classroom: {
          id: 5,
          name: 'วิชาคอมพิวเตอร์',
          isPortalEnabled: true,
          semester: { termNumber: 1, academicYear: '2569', isActive: true },
          user: { name: 'ครูสมศรี' },
        },
      },
    ]);
    mockPrisma.lineBinding.findFirst.mockResolvedValueOnce(null);
    mockPrisma.lineBinding.deleteMany.mockResolvedValueOnce({ count: 0 });
    mockPrisma.lineBinding.create.mockResolvedValueOnce({ id: 1 });

    const event: LineEvent = {
      type: 'message',
      replyToken: 'reply-bind-2',
      source: { type: 'user', userId: 'U123' },
      message: { type: 'text', id: 'm2', text: 'ผูก 65001 สมชาย' },
    };

    await processLineEvent(event, ACCESS_TOKEN, TEACHER_ID);

    expect(mockPrisma.lineBinding.create).toHaveBeenCalledWith({
      data: { lineUserId: 'U123', studentCode: '65001', classroomId: 5 },
    });
    expect(mockReplyMessage).toHaveBeenCalledWith(
      'reply-bind-2',
      [expect.objectContaining({ type: 'text', text: expect.stringContaining('ผูกบัญชีสำเร็จ') })],
      ACCESS_TOKEN
    );
  });

  it('blocks binding when bind rate limit is exceeded', async () => {
    mockCheckBindRateLimit.mockReturnValueOnce({
      allowed: false,
      message: '⏳ ส่งคำขอถี่เกินไป',
    } as { allowed: boolean; message?: string });

    const event: LineEvent = {
      type: 'message',
      replyToken: 'reply-bind-limit',
      source: { type: 'user', userId: 'U123' },
      message: { type: 'text', id: 'm3', text: 'ผูก 65001 สมชาย' },
    };

    await processLineEvent(event, ACCESS_TOKEN, TEACHER_ID);

    expect(mockReplyMessage).toHaveBeenCalledWith(
      'reply-bind-limit',
      [{ type: 'text', text: '⏳ ส่งคำขอถี่เกินไป' }],
      ACCESS_TOKEN
    );
    expect(mockPrisma.student.findMany).not.toHaveBeenCalled();
  });

  it('handles unbind command and removes existing binding', async () => {
    mockPrisma.lineBinding.findFirst.mockResolvedValueOnce({ id: 1, lineUserId: 'U123', studentCode: '65001' });
    mockPrisma.student.findFirst.mockResolvedValueOnce({ name: 'นายสมชาย ใจดี' });
    mockPrisma.lineBinding.deleteMany.mockResolvedValueOnce({ count: 1 });

    const event: LineEvent = {
      type: 'message',
      replyToken: 'reply-unbind-1',
      source: { type: 'user', userId: 'U123' },
      message: { type: 'text', id: 'm4', text: 'ยกเลิก' },
    };

    await processLineEvent(event, ACCESS_TOKEN, TEACHER_ID);

    expect(mockPrisma.lineBinding.deleteMany).toHaveBeenCalledWith({ where: { lineUserId: 'U123' } });
    expect(mockReplyMessage).toHaveBeenCalledWith(
      'reply-unbind-1',
      [expect.objectContaining({ type: 'text', text: expect.stringContaining('ลบการผูกบัญชี') })],
      ACCESS_TOKEN
    );
  });

  it('handles score query and records successful daily quota', async () => {
    mockPrisma.lineBinding.findFirst.mockResolvedValueOnce({
      id: 1,
      lineUserId: 'U123',
      studentCode: '65001',
      classroomId: 5,
    });
    mockPrisma.student.findMany.mockResolvedValueOnce([
      {
        id: 10,
        name: 'นายสมชาย ใจดี',
        studentCode: '65001',
        classroomId: 5,
        midtermScore: 15,
        finalScore: 20,
        examStatus: 'normal',
        affectiveScore: 18,
        classroom: {
          id: 5,
          name: 'วิชาคอมพิวเตอร์',
          isPortalEnabled: true,
          curriculumType: 'pvch',
          totalWeeks: 18,
          assignmentWeight: 20,
          postTestWeight: 30,
          affectiveWeight: 20,
          midtermWeight: 10,
          finalWeight: 20,
          midtermMaxScore: 20,
          finalMaxScore: 20,
          lateDeductionScore: 1,
          absentDeductionScore: 2,
          lateToAbsentRatio: 3,
          leaveToAbsentRatio: 2,
          totalClasses: 36,
          minAttendancePercent: 80,
          semester: { startDate: null },
        },
      },
    ]);
    mockPrisma.scoreStructure.findMany.mockResolvedValueOnce([
      { lessonNumber: 1, maxAssignmentScore: 10, maxPostTestScore: 10 },
    ]);
    mockPrisma.studentScore.findMany.mockResolvedValueOnce([
      { lessonNumber: 1, assignmentScore: 8, postTestScore: 9 },
    ]);
    mockPrisma.attendance.findMany.mockResolvedValueOnce([]);
    mockPrisma.gradeCriteria.findMany.mockResolvedValueOnce([]);

    const event: LineEvent = {
      type: 'message',
      replyToken: 'reply-score-1',
      source: { type: 'user', userId: 'U123' },
      message: { type: 'text', id: 'm5', text: 'คะแนน' },
    };

    await processLineEvent(event, ACCESS_TOKEN, TEACHER_ID);

    expect(mockCheckRateLimitAsync).toHaveBeenCalledWith({
      lineUserId: 'U123',
      studentCode: '65001',
      classroomId: 5,
      category: 'score',
    });
    expect(mockReplyMessage).toHaveBeenCalledWith(
      'reply-score-1',
      [expect.objectContaining({ type: 'flex' })],
      ACCESS_TOKEN
    );
    expect(mockRecordSuccessfulQueryAsync).toHaveBeenCalledWith({
      lineUserId: 'U123',
      studentCode: '65001',
      classroomId: 5,
      category: 'score',
    });
  });

  it('blocks score query when daily rate limit already used', async () => {
    mockPrisma.lineBinding.findFirst.mockResolvedValueOnce({
      id: 1,
      lineUserId: 'U123',
      studentCode: '65001',
      classroomId: 5,
    });
    mockPrisma.student.findMany.mockResolvedValueOnce([
      {
        id: 10,
        name: 'นายสมชาย ใจดี',
        studentCode: '65001',
        classroomId: 5,
        classroom: { id: 5, name: 'วิชาคอมพิวเตอร์', isPortalEnabled: true },
      },
    ]);
    mockCheckRateLimitAsync.mockResolvedValueOnce({
      allowed: false,
      message: '⚠️ ตรวจสอบวันนี้ไปแล้ว',
      categoryLabel: 'ข้อมูลคะแนน',
    } as { allowed: boolean; message?: string; categoryLabel: string });

    const event: LineEvent = {
      type: 'message',
      replyToken: 'reply-score-limit',
      source: { type: 'user', userId: 'U123' },
      message: { type: 'text', id: 'm6', text: 'คะแนน' },
    };

    await processLineEvent(event, ACCESS_TOKEN, TEACHER_ID);

    expect(mockReplyMessage).toHaveBeenCalledWith(
      'reply-score-limit',
      [{ type: 'text', text: '⚠️ ตรวจสอบวันนี้ไปแล้ว' }],
      ACCESS_TOKEN
    );
    expect(mockPrisma.studentScore.findMany).not.toHaveBeenCalled();
  });

  it('handles postback select_classroom when portal is open vs locked', async () => {
    // Open classroom
    mockPrisma.lineBinding.findFirst.mockResolvedValueOnce({ id: 1, lineUserId: 'U123', studentCode: '65001' });
    mockPrisma.student.findFirst.mockResolvedValueOnce({ id: 10 });
    mockPrisma.classroom.findUnique.mockResolvedValueOnce({
      name: 'วิชาเขียนโปรแกรม',
      isPortalEnabled: true,
      user: { name: 'ครูสมศรี' },
    });
    mockPrisma.lineBinding.update.mockResolvedValueOnce({ id: 1, classroomId: 8 });

    await processLineEvent(
      {
        type: 'postback',
        replyToken: 'reply-pb-1',
        source: { type: 'user', userId: 'U123' },
        postback: { data: 'action=select_classroom&classroom_id=8' },
      },
      ACCESS_TOKEN,
      TEACHER_ID
    );

    expect(mockPrisma.lineBinding.update).toHaveBeenCalledWith({
      where: { id: 1 },
      data: { classroomId: 8 },
    });
    expect(mockReplyMessage).toHaveBeenCalledWith(
      'reply-pb-1',
      [expect.objectContaining({ type: 'text', text: expect.stringContaining('เลือกวิชา "วิชาเขียนโปรแกรม" แล้ว') })],
      ACCESS_TOKEN
    );

    // Locked classroom
    vi.clearAllMocks();
    mockPrisma.lineBinding.findFirst.mockResolvedValueOnce({ id: 1, lineUserId: 'U123', studentCode: '65001' });
    mockPrisma.student.findFirst.mockResolvedValueOnce({ id: 11 });
    mockPrisma.classroom.findUnique.mockResolvedValueOnce({
      name: 'วิชาปิดชั่วคราว',
      isPortalEnabled: false,
      user: { name: 'ครูสมศรี' },
    });

    await processLineEvent(
      {
        type: 'postback',
        replyToken: 'reply-pb-2',
        source: { type: 'user', userId: 'U123' },
        postback: { data: 'action=select_classroom&classroom_id=9' },
      },
      ACCESS_TOKEN,
      TEACHER_ID
    );

    expect(mockPrisma.lineBinding.update).not.toHaveBeenCalled();
    expect(mockReplyMessage).toHaveBeenCalledWith(
      'reply-pb-2',
      [expect.objectContaining({ type: 'text', text: expect.stringContaining('ปิดการเข้าดูชั่วคราว') })],
      ACCESS_TOKEN
    );
  });

  it('processes multiple webhook events safely via Promise.allSettled', async () => {
    const events: LineEvent[] = [
      { type: 'follow', replyToken: 'r1', source: { type: 'user', userId: 'U1' } },
      { type: 'message', replyToken: 'r2', source: { type: 'user', userId: 'U2' }, message: { type: 'text', id: 'm10', text: 'unknown_cmd' } },
    ];

    await expect(
      processLineWebhookEvents(events, { channelAccessToken: ACCESS_TOKEN, userId: TEACHER_ID })
    ).resolves.toBeUndefined();

    expect(mockReplyMessage).toHaveBeenCalledTimes(2);
  });
});
