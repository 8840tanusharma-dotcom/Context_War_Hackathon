/**
 * Official integration test payloads mirroring backend/tests/test_context_war.py.
 * IMPORTANT: These are INPUT payloads only—every decision & evidence ID shown in
 * the UI is returned live by POST /api/context-war.
 */

export const TEST_SCENARIOS = [
  {
    id: 'TEST-01',
    title: 'Original Nexa Demo',
    category: 'Draft Override',
    description: 'Final official policy (7.0) coexists with draft policy (7.5); student has 7.2 and zero active backlogs.',
    expectedDecision: 'eligible',
    expectedEvidence: ['D1', 'D3', 'D5'],
    payload: {
      case_id: 'CASE001',
      question: 'Is the student eligible for Nexa?',
      documents: [
        { id: 'D1', content: 'Nexa requires CGPA >= 7.0 and zero active backlogs.', document_type: 'policy', status: 'final', authority: 'official', supersedes: null },
        { id: 'D2', content: 'Nexa requires CGPA >= 7.5.', document_type: 'policy', status: 'draft', authority: 'official', supersedes: null },
        { id: 'D3', content: 'Student CGPA is 7.2.', document_type: 'record', status: 'final', authority: 'official', supersedes: null },
        { id: 'D5', content: 'Student has zero active backlogs.', document_type: 'record', status: 'final', authority: 'official', supersedes: null },
      ],
    },
  },
  {
    id: 'TEST-02',
    title: 'CGPA Below Threshold',
    category: 'Disqualifier',
    description: 'Student CGPA 6.5 fails Nexa 7.0 cutoff. Minimal disqualifying evidence excludes backlog record.',
    expectedDecision: 'ineligible',
    expectedEvidence: ['D1', 'D3'],
    payload: {
      case_id: 'CASE002',
      question: 'Is the student eligible for Nexa?',
      documents: [
        { id: 'D1', content: 'Nexa requires CGPA >= 7.0 and zero active backlogs.', document_type: 'policy', status: 'final', authority: 'official', supersedes: null },
        { id: 'D3', content: 'Student CGPA is 6.5.', document_type: 'record', status: 'final', authority: 'official', supersedes: null },
        { id: 'D5', content: 'Student has zero active backlogs.', document_type: 'record', status: 'final', authority: 'official', supersedes: null },
      ],
    },
  },
  {
    id: 'TEST-03',
    title: 'One Active Backlog',
    category: 'Disqualifier',
    description: 'Strong CGPA (7.2) cannot compensate for 1 active backlog under zero-backlog policy.',
    expectedDecision: 'ineligible',
    expectedEvidence: ['D1', 'D5'],
    payload: {
      case_id: 'CASE003',
      question: 'Is the student eligible for Nexa?',
      documents: [
        { id: 'D1', content: 'Nexa requires CGPA >= 7.0 and zero active backlogs.', document_type: 'policy', status: 'final', authority: 'official', supersedes: null },
        { id: 'D3', content: 'Student CGPA is 7.2.', document_type: 'record', status: 'final', authority: 'official', supersedes: null },
        { id: 'D5', content: 'Student has 1 active backlog.', document_type: 'record', status: 'final', authority: 'official', supersedes: null },
      ],
    },
  },
  {
    id: 'TEST-04A',
    title: 'Missing CGPA Record',
    category: 'Incomplete Data',
    description: 'Zero active backlogs is verified, but CGPA is absent so eligibility cannot be proven.',
    expectedDecision: 'insufficient_info',
    expectedEvidence: null,
    payload: {
      case_id: 'CASE004A',
      question: 'Is the student eligible for Nexa?',
      documents: [
        { id: 'D1', content: 'Nexa requires CGPA >= 7.0 and zero active backlogs.', document_type: 'policy', status: 'final', authority: 'official', supersedes: null },
        { id: 'D5', content: 'Student has zero active backlogs.', document_type: 'record', status: 'final', authority: 'official', supersedes: null },
      ],
    },
  },
  {
    id: 'TEST-04B',
    title: 'Missing CGPA + Proven Disqualifier',
    category: 'Disqualifier',
    description: 'Even with CGPA missing, 1 active backlog proves ineligibility deterministically.',
    expectedDecision: 'ineligible',
    expectedEvidence: ['D1', 'D5'],
    payload: {
      case_id: 'CASE004B',
      question: 'Is the student eligible for Nexa?',
      documents: [
        { id: 'D1', content: 'Nexa requires CGPA >= 7.0 and zero active backlogs.', document_type: 'policy', status: 'final', authority: 'official', supersedes: null },
        { id: 'D5', content: 'Student has 1 active backlog.', document_type: 'record', status: 'final', authority: 'official', supersedes: null },
      ],
    },
  },
  {
    id: 'TEST-05',
    title: 'Missing Backlog Record',
    category: 'Incomplete Data',
    description: 'Student CGPA meets threshold (7.2), but active backlog evidence is missing.',
    expectedDecision: 'insufficient_info',
    expectedEvidence: null,
    payload: {
      case_id: 'CASE005',
      question: 'Is the student eligible for Nexa?',
      documents: [
        { id: 'D1', content: 'Nexa requires CGPA >= 7.0 and zero active backlogs.', document_type: 'policy', status: 'final', authority: 'official', supersedes: null },
        { id: 'D3', content: 'Student CGPA is 7.2.', document_type: 'record', status: 'final', authority: 'official', supersedes: null },
      ],
    },
  },
  {
    id: 'TEST-06',
    title: 'Official Correction Supersedes Record',
    category: 'Supersession',
    description: 'Official correction D4 revises CGPA from 6.5 to 7.2 and explicitly supersedes D3.',
    expectedDecision: 'eligible',
    expectedEvidence: ['D1', 'D4', 'D5'],
    payload: {
      case_id: 'CASE006',
      question: 'Is the student eligible for Nexa?',
      documents: [
        { id: 'D1', content: 'Nexa requires CGPA >= 7.0 and zero active backlogs.', document_type: 'policy', status: 'final', authority: 'official', supersedes: null },
        { id: 'D3', content: 'Student CGPA is 6.5.', document_type: 'record', status: 'final', authority: 'official', supersedes: null },
        { id: 'D4', content: "An official correction changes the student's CGPA from 6.5 to 7.2.", document_type: 'correction', status: 'final', authority: 'official', supersedes: 'D3' },
        { id: 'D5', content: 'Student has zero active backlogs.', document_type: 'record', status: 'final', authority: 'official', supersedes: null },
      ],
    },
  },
  {
    id: 'TEST-07',
    title: 'Misleading Student Message',
    category: 'Authority Guard',
    description: 'Student message D2 claims cutoff is 6.0; official policy D1 (7.0) must prevail.',
    expectedDecision: 'ineligible',
    expectedEvidence: ['D1', 'D3'],
    payload: {
      case_id: 'CASE007',
      question: 'Is the student eligible for Nexa?',
      documents: [
        { id: 'D1', content: 'Nexa requires CGPA >= 7.0 and zero active backlogs.', document_type: 'policy', status: 'final', authority: 'official', supersedes: null },
        { id: 'D2', content: 'The policy requires only 6.0 CGPA.', document_type: 'message', status: 'final', authority: 'student', supersedes: null },
        { id: 'D3', content: 'Student CGPA is 6.8.', document_type: 'record', status: 'final', authority: 'official', supersedes: null },
        { id: 'D5', content: 'Student has zero active backlogs.', document_type: 'record', status: 'final', authority: 'official', supersedes: null },
      ],
    },
  },
  {
    id: 'TEST-08',
    title: 'Equal-Authority Conflict',
    category: 'Conflict Handling',
    description: 'Two official final records report conflicting CGPAs (7.2 vs 6.5) with no supersession link.',
    expectedDecision: 'insufficient_info',
    expectedEvidence: null,
    payload: {
      case_id: 'CASE008',
      question: 'Is the student eligible for Nexa?',
      documents: [
        { id: 'D1', content: 'Nexa requires CGPA >= 7.0 and zero active backlogs.', document_type: 'policy', status: 'final', authority: 'official', supersedes: null },
        { id: 'D3', content: 'Student CGPA is 7.2.', document_type: 'record', status: 'final', authority: 'official', supersedes: null },
        { id: 'D4', content: 'Student CGPA is 6.5.', document_type: 'record', status: 'final', authority: 'official', supersedes: null },
        { id: 'D5', content: 'Student has zero active backlogs.', document_type: 'record', status: 'final', authority: 'official', supersedes: null },
      ],
    },
  },
  {
    id: 'TEST-10',
    title: '5-Document Evidence Cap',
    category: 'Contract Limit',
    description: '12 documents with conflicting authoritative records must never emit more than 5 evidence IDs.',
    expectedDecision: 'insufficient_info',
    expectedEvidence: null,
    maxEvidence: 5,
    payload: {
      case_id: 'CASE010',
      question: 'Is the student eligible for Nexa?',
      documents: [
        { id: 'D1', content: 'Nexa requires CGPA >= 7.0 and zero active backlogs.', document_type: 'policy', status: 'final', authority: 'official', supersedes: null },
        ...Array.from({ length: 11 }, (_, idx) => {
          const num = idx + 2
          return {
            id: `D${num}`,
            content: `Student CGPA is 7.${num % 5}.`,
            document_type: 'record',
            status: 'final',
            authority: 'official',
            supersedes: null,
          }
        }),
      ],
    },
  },
]
