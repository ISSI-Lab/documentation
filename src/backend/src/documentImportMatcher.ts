import {
  ContainerChildElement,
  DocumentElementConfig,
  DocumentImportMatchEntry,
  DocumentImportMissingEntry,
  DocumentImportPreviewResult,
  IterationGroupItem,
  Template,
  UnmappedImportedSection,
} from './models';
import { parseFrontmatter, slugifyId } from './templateSyntax';

export interface ParsedMarkdownSection {
  heading: string;
  level: number; // 1 = ##, 2 = ###, 3 = ####, etc.
  anchor_id: string | null;
  source_line: number;
  content: string;
  raw_lines: string[];
}

export interface ParsedDocumentMarkdown {
  frontmatter: Record<string, any>;
  sections: ParsedMarkdownSection[];
  preamble: string;
}

function normalizeHeading(text: string): string {
  return text
    .toLowerCase()
    .replace(/[`*_~]/g, '')
    .replace(/^\d+(?:\.\d+)*\s*[.):-]?\s*/, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenJaccardSimilarity(a: string, b: string): number {
  const normA = normalizeHeading(a);
  const normB = normalizeHeading(b);
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;

  const setA = new Set(normA.split(' ').filter((w) => w.length > 1));
  const setB = new Set(normB.split(' ').filter((w) => w.length > 1));
  if (setA.size === 0 || setB.size === 0) return 0;

  let intersection = 0;
  for (const w of setA) {
    if (setB.has(w)) intersection++;
  }
  const union = new Set([...setA, ...setB]).size;
  return union === 0 ? 0 : intersection / union;
}

function isIterativeElement(elem: DocumentElementConfig): boolean {
  return (
    elem.field_type === 'iteration_container' ||
    elem.field_type === 'iteration_group' ||
    elem.field_type === 'interactive_list' ||
    elem.field_type === 'repeatable_list' ||
    Boolean(elem.container_children && elem.container_children.length > 0) ||
    Boolean(elem.iteration_fields && elem.iteration_fields.length > 0)
  );
}

function getContainerChildren(elem: DocumentElementConfig): ContainerChildElement[] {
  if (elem.container_children && elem.container_children.length > 0) {
    return elem.container_children;
  }
  if (elem.iteration_fields && elem.iteration_fields.length > 0) {
    return elem.iteration_fields.map((f, idx) => ({
      id: f.id || `field_${idx + 1}`,
      type: 'key_value' as const,
      key: f.key,
      label: f.label || f.key,
      description: f.description,
      placeholder: f.placeholder,
      default_value: f.default_value,
    }));
  }
  return [
    { id: 'reason', type: 'key_value', key: 'Reason', label: 'Reason' },
    { id: 'todo', type: 'key_value', key: 'Todo', label: 'Todo' },
    { id: 'response', type: 'key_value', key: 'Response', label: 'Response' },
  ];
}

function stripHtmlComments(text: string): string {
  return text.replace(/<!--[\s\S]*?-->/g, '').trim();
}

/**
 * Parses a Markdown document into frontmatter + heading sections.
 * Ignores `#` lines inside fenced code blocks.
 * Tree-aware grouping is performed during matching against the template schema.
 */
export function parseDocumentMarkdown(raw: string): ParsedDocumentMarkdown {
  const { data: fm, body, bodyStartLine } = parseFrontmatter(raw || '');
  const lines = body.split('\n');

  const sections: ParsedMarkdownSection[] = [];
  const preambleLines: string[] = [];
  let current: ParsedMarkdownSection | null = null;
  let inFence = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNum = bodyStartLine + i;
    const trimmed = line.trim();

    if (/^(`{3,}|~{3,})/.test(trimmed)) {
      inFence = !inFence;
      if (current) current.raw_lines.push(line);
      else preambleLines.push(line);
      continue;
    }

    if (!inFence) {
      const h1Match = line.match(/^#\s+(.+?)\s*$/);
      if (h1Match && sections.length === 0 && !current) {
        if (!fm.title) {
          fm.title = h1Match[1].replace(/<!--[\s\S]*?-->/g, '').trim();
        }
        continue;
      }

      const headingMatch = line.match(/^(#{2,6})\s+(.+?)\s*$/);
      if (headingMatch) {
        if (current) {
          current.content = stripHtmlComments(current.raw_lines.join('\n'));
          sections.push(current);
        }
        const hashes = headingMatch[1];
        let headingText = headingMatch[2].trim();
        let anchorId: string | null = null;

        const anchorMatch = headingText.match(/<!--\s*@(?:elem|id|section):\s*([^\s|>-]+)\s*-->\s*$/i);
        if (anchorMatch) {
          anchorId = anchorMatch[1].trim();
          headingText = headingText.slice(0, anchorMatch.index).trim();
        }

        current = {
          heading: headingText,
          level: Math.max(1, hashes.length - 1),
          anchor_id: anchorId,
          source_line: lineNum,
          content: '',
          raw_lines: [],
        };
        continue;
      }
    }

    if (current) {
      current.raw_lines.push(line);
    } else {
      preambleLines.push(line);
    }
  }

  if (current) {
    current.content = stripHtmlComments(current.raw_lines.join('\n'));
    sections.push(current);
  }

  return {
    frontmatter: fm,
    sections,
    preamble: stripHtmlComments(preambleLines.join('\n')),
  };
}

function findElementMatch(
  sec: ParsedMarkdownSection,
  elements: DocumentElementConfig[],
  usedElemIds: Set<string>
): { elem: DocumentElementConfig; tier: 'exact_anchor' | 'normalized_heading' | 'fuzzy'; confidence: number } | null {
  // Tier 1: Exact anchor match
  if (sec.anchor_id) {
    const exact = elements.find((e) => e.id === sec.anchor_id && !usedElemIds.has(e.id));
    if (exact) {
      return { elem: exact, tier: 'exact_anchor', confidence: 1.0 };
    }
  }

  // Tier 2: Normalized heading match
  const secNorm = normalizeHeading(sec.heading);
  if (secNorm) {
    for (const elem of elements) {
      if (usedElemIds.has(elem.id)) continue;
      const labelNorm = normalizeHeading(elem.label);
      const idNorm = normalizeHeading(elem.id.replace(/_/g, ' '));
      if (secNorm === labelNorm || secNorm === idNorm) {
        return { elem: elem, tier: 'normalized_heading', confidence: 0.95 };
      }
    }
  }

  // Tier 3: Fuzzy token overlap
  let best: { elem: DocumentElementConfig; score: number } | null = null;
  for (const elem of elements) {
    if (usedElemIds.has(elem.id)) continue;
    const score = Math.max(
      tokenJaccardSimilarity(sec.heading, elem.label),
      tokenJaccardSimilarity(sec.heading, elem.id.replace(/_/g, ' '))
    );
    if (score >= 0.6 && (!best || score > best.score)) {
      best = { elem, score };
    }
  }
  if (best) {
    return { elem: best.elem, tier: 'fuzzy', confidence: Number(best.score.toFixed(2)) };
  }

  return null;
}

function parseIterationContent(
  rawText: string,
  elem: DocumentElementConfig,
  sourceLine: number
): {
  items: IterationGroupItem[];
  warnings: string[];
  extraKeys: UnmappedImportedSection[];
} {
  const warnings: string[] = [];
  const extraKeys: UnmappedImportedSection[] = [];
  const children = getContainerChildren(elem);
  const kvChildren = children.filter((c) => c.type === 'key_value');
  const mdChildren = children.filter((c) => c.type === 'markdown_text');

  const lines = rawText.replace(/\r\n/g, '\n').split('\n');
  const subHeadingPrefix = '#'.repeat(Math.max(1, Math.min((elem.level || 1) + 1, 4)) + 1);
  const iterHeadingRegex = new RegExp(`^#{${Math.max(2, subHeadingPrefix.length - 1)},${Math.min(5, subHeadingPrefix.length + 1)}}\\s+(.+?)\\s*$`);
  const mdChildHeadingRegex = /^#{3,6}\s+(.+?)\s*$/;

  interface RawIterBlock {
    title: string;
    line: number;
    lines: string[];
  }

  const blocks: RawIterBlock[] = [];
  let currentBlock: RawIterBlock | null = null;
  let inFence = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trim = line.trim();
    if (/^(`{3,}|~{3,})/.test(trim)) {
      inFence = !inFence;
      if (currentBlock) currentBlock.lines.push(line);
      continue;
    }

    if (!inFence) {
      const m = line.match(iterHeadingRegex);
      if (m) {
        const headingText = m[1].trim();
        // Don't split on markdown_text child headings if they belong to the current iteration
        const isChildMdHeading = mdChildren.some(
          (c) => normalizeHeading(c.label || c.id) === normalizeHeading(headingText)
        );
        if (!isChildMdHeading) {
          if (currentBlock) blocks.push(currentBlock);
          currentBlock = {
            title: headingText,
            line: sourceLine + i,
            lines: [],
          };
          continue;
        }
      }
    }

    if (currentBlock) {
      currentBlock.lines.push(line);
    }
  }
  if (currentBlock) blocks.push(currentBlock);

  if (blocks.length === 0) {
    if (rawText.trim()) {
      warnings.push(
        `Section "${elem.label}" did not contain "### Iteration #N" subheadings; content placed in Iteration #1.`
      );
      const values: Record<string, string> = {};
      for (const c of kvChildren) {
        values[c.key || c.id] = '';
      }
      if (mdChildren.length > 0) {
        values[mdChildren[0].id] = rawText.trim();
      } else if (kvChildren.length > 0) {
        values[kvChildren[0].key || kvChildren[0].id] = rawText.trim();
      }
      return {
        items: [
          {
            id: `iter_imp_1`,
            iteration_number: 1,
            title: 'Iteration #1',
            values,
            fields: kvChildren.map((c) => ({
              key: c.key || c.id,
              value: values[c.key || c.id] || '',
            })),
          },
        ],
        warnings,
        extraKeys,
      };
    }
    return { items: [], warnings, extraKeys };
  }

  const items: IterationGroupItem[] = [];

  blocks.forEach((blk, idx) => {
    const iterNum = idx + 1;
    const values: Record<string, string> = {};
    for (const c of kvChildren) {
      values[c.key || c.id] = '';
    }
    for (const c of mdChildren) {
      values[c.id] = '';
    }

    let currentKey: string | null = null;
    let currentKeyIsExtra = false;
    let currentMdChildId: string | null = null;
    const extraBuffer: Record<string, string[]> = {};
    let blkInFence = false;
    let matchedAnyKv = false;

    for (const bLine of blk.lines) {
      const bTrim = bLine.trim();
      if (/^(`{3,}|~{3,})/.test(bTrim)) {
        blkInFence = !blkInFence;
      }

      if (!blkInFence) {
        // Check #### Label for markdown_text child
        const mdMatch = bLine.match(mdChildHeadingRegex);
        if (mdMatch) {
          const mdLabelNorm = normalizeHeading(mdMatch[1]);
          const targetChild = mdChildren.find(
            (c) => normalizeHeading(c.label || c.id) === mdLabelNorm
          );
          if (targetChild) {
            currentMdChildId = targetChild.id;
            currentKey = null;
            currentKeyIsExtra = false;
            continue;
          }
        }

        // Check - **Key:** Value
        const kvMatch = bLine.match(/^[-*]\s+\*\*([^:*]+?)(?::\*\*|\*\*:)\s*(.*)$/);
        if (kvMatch) {
          const rawKey = kvMatch[1].trim();
          const rawVal = kvMatch[2] || '';
          currentMdChildId = null;

          const matchedChild = kvChildren.find(
            (c) => normalizeHeading(c.key || c.label || c.id) === normalizeHeading(rawKey)
          );
          if (matchedChild) {
            matchedAnyKv = true;
            const k = matchedChild.key || matchedChild.id;
            values[k] = rawVal.trim();
            currentKey = k;
            currentKeyIsExtra = false;
          } else {
            currentKey = rawKey;
            currentKeyIsExtra = true;
            extraBuffer[rawKey] = rawVal.trim() ? [rawVal.trim()] : [];
            warnings.push(
              `Iteration "${blk.title}" in "${elem.label}" has extra key "${rawKey}" (saved to Unmapped Imported Sections).`
            );
          }
          continue;
        }
      }

      if (currentMdChildId) {
        values[currentMdChildId] = values[currentMdChildId]
          ? `${values[currentMdChildId]}\n${bLine}`
          : bLine;
      } else if (currentKey && !currentKeyIsExtra) {
        const cont = bLine.startsWith('  ') ? bLine.slice(2) : bLine;
        values[currentKey] = values[currentKey] ? `${values[currentKey]}\n${cont}` : cont.trim();
      } else if (currentKey && currentKeyIsExtra) {
        extraBuffer[currentKey].push(bLine.startsWith('  ') ? bLine.slice(2) : bLine);
      }
    }

    // Legacy fallback: if no `- **Key:**` matched at all, place block prose in first field
    if (!matchedAnyKv && Object.keys(extraBuffer).length === 0) {
      const prose = blk.lines.join('\n').trim();
      if (prose) {
        if (mdChildren.length > 0 && !values[mdChildren[0].id]) {
          values[mdChildren[0].id] = prose;
        } else if (kvChildren.length > 0) {
          values[kvChildren[0].key || kvChildren[0].id] = prose;
        }
      }
    }

    // Report missing keys inside iteration
    for (const c of kvChildren) {
      const k = c.key || c.id;
      if (!values[k] || !values[k].trim()) {
        warnings.push(`Iteration "${blk.title}" in "${elem.label}" is missing value for "${k}".`);
      }
    }

    // Capture extra keys as unmapped sections
    for (const [exKey, exLines] of Object.entries(extraBuffer)) {
      extraKeys.push({
        id: `unmapped_iter_${elem.id}_${iterNum}_${slugifyId(exKey)}`,
        heading: `${elem.label} › ${blk.title} › ${exKey}`,
        level: Math.min((elem.level || 1) + 2, 4),
        content: exLines.join('\n').trim(),
        source_line: blk.line,
        reason: 'extra_iteration_key',
      });
    }

    items.push({
      id: `iter_imp_${iterNum}_${slugifyId(blk.title)}`,
      iteration_number: iterNum,
      title: blk.title || `Iteration #${iterNum}`,
      values,
      fields: kvChildren.map((c) => ({
        key: c.key || c.id,
        value: (values[c.key || c.id] || '').trim(),
      })),
    });
  });

  return { items, warnings, extraKeys };
}

function normalizeElementValue(
  elem: DocumentElementConfig,
  rawContent: string,
  sourceLine: number
): { value: any; warnings: string[]; unmapped: UnmappedImportedSection[] } {
  const warnings: string[] = [];
  const unmapped: UnmappedImportedSection[] = [];
  const trimmed = rawContent.trim();

  if (isIterativeElement(elem)) {
    const res = parseIterationContent(trimmed, elem, sourceLine);
    return { value: res.items, warnings: res.warnings, unmapped: res.extraKeys };
  }

  switch (elem.field_type) {
    case 'pure_markdown': {
      const baseline = (elem.view_markdown || String(elem.default_value || '')).trim();
      if (trimmed && baseline && normalizeHeading(trimmed) !== normalizeHeading(baseline)) {
        warnings.push(
          `View-only section "${elem.label}" was modified in the uploaded Markdown; original template text kept and uploaded diff saved to Unmapped Imported Sections.`
        );
        unmapped.push({
          id: `unmapped_ro_${elem.id}_${sourceLine}`,
          heading: `${elem.label} (Uploaded Diff)`,
          level: elem.level || 1,
          content: trimmed,
          source_line: sourceLine,
          reason: 'readonly_diff',
        });
      }
      return { value: elem.default_value ?? baseline, warnings, unmapped };
    }

    case 'select': {
      const cleaned = trimmed
        .replace(/^\*\*Selection:\*\*\s*/i, '')
        .replace(/`/g, '')
        .trim();
      const opts = elem.options || [];
      const exact = opts.find((o) => o.toLowerCase() === cleaned.toLowerCase());
      if (exact) {
        return { value: exact, warnings, unmapped };
      }
      if (cleaned) {
        warnings.push(
          `Field "${elem.label}" value "${cleaned}" is not in allowed options [${opts.join(', ')}].`
        );
      }
      return { value: cleaned || elem.default_value || '', warnings, unmapped };
    }

    case 'code': {
      const fenceMatch = trimmed.match(/^```[^\n]*\n([\s\S]*?)\n?```$/);
      return { value: fenceMatch ? fenceMatch[1] : trimmed, warnings, unmapped };
    }

    case 'callout': {
      const out = trimmed
        .split('\n')
        .map((l) => l.replace(/^>\s?/, ''))
        .filter((l, idx) => !(idx === 0 && /^\[![A-Z]+\]$/i.test(l.trim())))
        .join('\n')
        .trim();
      return { value: out, warnings, unmapped };
    }

    case 'checklist': {
      const normalizedLines = trimmed
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .map((l) => {
          if (/^-\s*\[[xX ]\]\s*/.test(l)) return l.replace(/^-\s*\[X\]/, '- [x]');
          if (/^[-*]\s+/.test(l)) return `- [ ] ${l.replace(/^[-*]\s+/, '')}`;
          return `- [ ] ${l}`;
        });
      return { value: normalizedLines.join('\n'), warnings, unmapped };
    }

    case 'interactive_field': {
      const kv = trimmed.match(/^\*\*([^:*]+?)(?::\*\*|\*\*:)\s*([\s\S]*)$/);
      return {
        value: kv ? kv[2].trim() : trimmed,
        warnings,
        unmapped,
      };
    }

    default:
      return { value: trimmed, warnings, unmapped };
  }
}

/**
 * Matches a parsed Markdown document against a preset Template schema using a 4-tier pipeline.
 * Tree-aware: deeper subheadings inside a matched markdown section are folded into that section
 * unless they match another template element at that level.
 */
export function matchDocumentToTemplate(
  parsed: ParsedDocumentMarkdown,
  template: Template
): DocumentImportPreviewResult {
  const elements = [...(template.document_elements || [])].sort(
    (a, b) => (a.order ?? 0) - (b.order ?? 0)
  );
  const usedElemIds = new Set<string>();
  const matched: DocumentImportMatchEntry[] = [];
  const suggested: DocumentImportMatchEntry[] = [];
  const extra: UnmappedImportedSection[] = [];
  const warnings: string[] = [];
  const elementsData: Record<string, any> = {};
  const unmappedSections: UnmappedImportedSection[] = [];

  let i = 0;
  while (i < parsed.sections.length) {
    const sec = parsed.sections[i];
    const match = findElementMatch(sec, elements, usedElemIds);

    if (!match) {
      extra.push({
        id: `unmapped_${sec.source_line}_${slugifyId(sec.heading)}`,
        heading: sec.heading,
        level: sec.level,
        content: sec.content,
        source_line: sec.source_line,
        reason: 'extra_section',
      });
      i++;
      continue;
    }

    usedElemIds.add(match.elem.id);

    // Fold deeper subheadings into this matched element's content unless they match another template element
    const combinedLines = [...sec.raw_lines];
    let j = i + 1;
    while (j < parsed.sections.length) {
      const next = parsed.sections[j];
      if (next.level <= sec.level) break;
      // Iterative containers parse their own deeper headings
      if (!isIterativeElement(match.elem)) {
        const subMatch = findElementMatch(next, elements, usedElemIds);
        if (subMatch && subMatch.tier !== 'fuzzy') break;
      }
      const hashes = '#'.repeat(next.level + 1);
      combinedLines.push('');
      combinedLines.push(`${hashes} ${next.heading}`);
      combinedLines.push(...next.raw_lines);
      j++;
    }

    const combinedContent = stripHtmlComments(combinedLines.join('\n'));
    const normalized = normalizeElementValue(match.elem, combinedContent, sec.source_line);

    warnings.push(...normalized.warnings);
    unmappedSections.push(...normalized.unmapped);

    const entry: DocumentImportMatchEntry = {
      element_id: match.elem.id,
      element_label: match.elem.label,
      field_type: match.elem.field_type,
      required: match.elem.required,
      heading: sec.heading,
      level: sec.level,
      source_line: sec.source_line,
      match_tier: match.tier,
      confidence: match.confidence,
      raw_content: combinedContent,
      parsed_value: normalized.value,
      warnings: normalized.warnings,
    };

    if (sec.level !== (match.elem.level || 1)) {
      entry.warnings.push(
        `Heading level mismatch: uploaded H${sec.level + 1}, template expects H${(match.elem.level || 1) + 1}.`
      );
    }

    if (match.tier === 'fuzzy') {
      suggested.push(entry);
    } else {
      matched.push(entry);
    }

    elementsData[match.elem.id] = normalized.value;
    i = j;
  }

  // Classify missing template elements
  const missing: DocumentImportMissingEntry[] = [];
  for (const elem of elements) {
    if (!usedElemIds.has(elem.id)) {
      missing.push({
        element_id: elem.id,
        element_label: elem.label,
        field_type: elem.field_type,
        required: elem.required,
        default_value: elem.default_value,
        status: elem.required ? 'missing_required' : 'missing_optional',
      });
      if (elementsData[elem.id] === undefined) {
        elementsData[elem.id] = elem.default_value !== undefined ? elem.default_value : '';
      }
    }
  }

  // Preserve extra sections in unmapped_sections by default (non-blocking)
  unmappedSections.unshift(...extra);

  return {
    template_id: template.id,
    template_title: template.title,
    frontmatter: {
      template_id: parsed.frontmatter.template_id ? String(parsed.frontmatter.template_id) : undefined,
      template_title: parsed.frontmatter.template_title ? String(parsed.frontmatter.template_title) : undefined,
      title: parsed.frontmatter.title ? String(parsed.frontmatter.title) : undefined,
      author: parsed.frontmatter.author ? String(parsed.frontmatter.author) : undefined,
      status: parsed.frontmatter.status ? String(parsed.frontmatter.status) : undefined,
      tags: Array.isArray(parsed.frontmatter.tags)
        ? parsed.frontmatter.tags.map((t: any) => String(t).trim()).filter(Boolean)
        : undefined,
    },
    matched,
    suggested,
    missing,
    extra,
    warnings,
    elements_data: elementsData,
    unmapped_sections: unmappedSections,
  };
}
