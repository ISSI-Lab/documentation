import {
  ContainerChildElement,
  ContainerChildType,
  DocumentElementConfig,
  DocumentElementType,
  Template,
  TemplateImportError,
  TemplateImportParseResult,
} from './models';

export const VALID_ELEMENT_TYPES: ReadonlySet<DocumentElementType> = new Set([
  'iteration_container',
  'iteration_group',
  'pure_markdown',
  'interactive_field',
  'interactive_list',
  'repeatable_list',
  'markdown',
  'short_text',
  'select',
  'callout',
  'code',
  'checklist',
]);

const VALID_CHILD_TYPES: ReadonlySet<ContainerChildType> = new Set([
  'key_value',
  'markdown_text',
  'markdown_readonly',
]);

export function slugifyId(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/^\d+(?:\.\d+)*\s*[.):-]?\s*/, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'section'
  );
}

/**
 * Lightweight zero-dependency YAML frontmatter parser for flat key/value pairs,
 * quoted strings, booleans, numbers, inline arrays ([a, b, c]), and block lists (- item).
 */
export function parseFrontmatter(raw: string): {
  data: Record<string, any>;
  body: string;
  bodyStartLine: number;
} {
  const normalized = raw.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');

  if (lines.length === 0 || lines[0].trim() !== '---') {
    return { data: {}, body: normalized, bodyStartLine: 1 };
  }

  let endIdx = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === '---') {
      endIdx = i;
      break;
    }
  }

  if (endIdx === -1) {
    return { data: {}, body: normalized, bodyStartLine: 1 };
  }

  const data: Record<string, any> = {};
  let currentListKey: string | null = null;

  for (let i = 1; i < endIdx; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    if (trimmed.startsWith('- ') && currentListKey) {
      if (!Array.isArray(data[currentListKey])) {
        data[currentListKey] = [];
      }
      data[currentListKey].push(unquoteValue(trimmed.slice(2).trim()));
      continue;
    }

    const colonIdx = trimmed.indexOf(':');
    if (colonIdx === -1) continue;

    const key = trimmed.slice(0, colonIdx).trim();
    const rawVal = trimmed.slice(colonIdx + 1).trim();
    currentListKey = null;

    if (rawVal === '') {
      data[key] = [];
      currentListKey = key;
    } else if (rawVal.startsWith('[') && rawVal.endsWith(']')) {
      const inner = rawVal.slice(1, -1).trim();
      data[key] = inner
        ? splitListValues(inner).map((item) => unquoteValue(item.trim()))
        : [];
    } else {
      data[key] = parseScalar(rawVal);
    }
  }

  const body = lines.slice(endIdx + 1).join('\n');
  return { data, body, bodyStartLine: endIdx + 2 };
}

function unquoteValue(val: string): string {
  if (
    (val.startsWith('"') && val.endsWith('"')) ||
    (val.startsWith("'") && val.endsWith("'"))
  ) {
    return val.slice(1, -1);
  }
  return val;
}

function parseScalar(rawVal: string): any {
  const unquoted = unquoteValue(rawVal);
  if (rawVal === unquoted) {
    if (unquoted.toLowerCase() === 'true') return true;
    if (unquoted.toLowerCase() === 'false') return false;
    if (/^-?\d+(\.\d+)?$/.test(unquoted)) return Number(unquoted);
  }
  return unquoted;
}

function splitListValues(inner: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuote: string | null = null;
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if ((ch === '"' || ch === "'") && !inQuote) {
      inQuote = ch;
      current += ch;
    } else if (ch === inQuote) {
      inQuote = null;
      current += ch;
    } else if (ch === ',' && !inQuote) {
      if (current.trim()) result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) result.push(current.trim());
  return result;
}

/**
 * Parses pipe-delimited directive attributes like:
 * `id: severity | type: select | required: true | options: [Sev-1, Sev-2]`
 */
export function parseDirectiveAttributes(attrStr: string): Record<string, any> {
  const attrs: Record<string, any> = {};
  const parts: string[] = [];
  let current = '';
  let bracketDepth = 0;
  let inQuote: string | null = null;

  for (let i = 0; i < attrStr.length; i++) {
    const ch = attrStr[i];
    if ((ch === '"' || ch === "'") && !inQuote) {
      inQuote = ch;
      current += ch;
    } else if (ch === inQuote) {
      inQuote = null;
      current += ch;
    } else if (ch === '[' && !inQuote) {
      bracketDepth++;
      current += ch;
    } else if (ch === ']' && !inQuote && bracketDepth > 0) {
      bracketDepth--;
      current += ch;
    } else if (ch === '|' && !inQuote && bracketDepth === 0) {
      if (current.trim()) parts.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current.trim());

  for (const part of parts) {
    const colonIdx = part.indexOf(':');
    if (colonIdx === -1) continue;
    const key = part.slice(0, colonIdx).trim().toLowerCase();
    const rawVal = part.slice(colonIdx + 1).trim();
    if (rawVal.startsWith('[') && rawVal.endsWith(']')) {
      const inner = rawVal.slice(1, -1).trim();
      attrs[key] = inner
        ? splitListValues(inner).map((item) => unquoteValue(item.trim()))
        : [];
    } else {
      attrs[key] = parseScalar(rawVal);
    }
  }
  return attrs;
}

function isIterativeType(fieldType: DocumentElementType): boolean {
  return (
    fieldType === 'iteration_container' ||
    fieldType === 'iteration_group' ||
    fieldType === 'interactive_list' ||
    fieldType === 'repeatable_list'
  );
}

/**
 * Parses a `.template.md` file into a Template payload.
 * Enforces explicit `type:` on every heading directive.
 */
export function parseTemplateMarkdown(raw: string): TemplateImportParseResult {
  const errors: TemplateImportError[] = [];
  const warnings: string[] = [];

  if (!raw || !raw.trim()) {
    return {
      valid: false,
      format: 'template_md',
      errors: [{ line: 1, message: 'Template content is empty.' }],
      warnings,
      template: null,
    };
  }

  const { data: fm, body, bodyStartLine } = parseFrontmatter(raw);
  const lines = body.split('\n');

  interface RawSection {
    heading: string;
    level: number;
    line: number;
    attrs: Record<string, any>;
    hasDirective: boolean;
    bodyLines: string[];
  }

  const sections: RawSection[] = [];
  let current: RawSection | null = null;
  let inFence = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNum = bodyStartLine + i;
    const trimmed = line.trim();

    if (/^(`{3,}|~{3,})/.test(trimmed)) {
      inFence = !inFence;
      if (current) current.bodyLines.push(line);
      continue;
    }

    if (!inFence) {
      const headingMatch = line.match(/^(#{2,4})\s+(.+?)\s*$/);
      if (headingMatch) {
        if (current) sections.push(current);
        const hashes = headingMatch[1];
        let headingText = headingMatch[2].trim();
        let attrs: Record<string, any> = {};
        let hasDirective = false;

        const dirMatch = headingText.match(/<!--\s*@([^>]*?)\s*-->\s*$/);
        if (dirMatch) {
          hasDirective = true;
          attrs = parseDirectiveAttributes(dirMatch[1]);
          headingText = headingText.slice(0, dirMatch.index).trim();
        }

        current = {
          heading: headingText,
          level: Math.min(Math.max(hashes.length - 1, 1), 3),
          line: lineNum,
          attrs,
          hasDirective,
          bodyLines: [],
        };
        continue;
      }
    }

    if (current) {
      current.bodyLines.push(line);
    }
  }
  if (current) sections.push(current);

  if (sections.length === 0) {
    errors.push({
      line: bodyStartLine,
      message: 'No template sections found. Use H2 (##), H3 (###), or H4 (####) headings with <!-- @type: ... --> directives.',
    });
  }

  const seenIds = new Set<string>();
  const elements: DocumentElementConfig[] = [];

  sections.forEach((sec, idx) => {
    const rawType = sec.attrs.type ? String(sec.attrs.type).trim().toLowerCase() : '';
    if (!sec.hasDirective || !rawType) {
      errors.push({
        line: sec.line,
        heading: sec.heading,
        message: `Heading "${sec.heading}" is missing an explicit type directive (e.g., <!-- @id: ${slugifyId(sec.heading)} | type: markdown -->).`,
      });
      return;
    }

    if (!VALID_ELEMENT_TYPES.has(rawType as DocumentElementType)) {
      errors.push({
        line: sec.line,
        heading: sec.heading,
        message: `Invalid field type "${rawType}". Allowed types: ${Array.from(VALID_ELEMENT_TYPES).join(', ')}.`,
      });
      return;
    }

    const fieldType = rawType as DocumentElementType;
    const elemId = sec.attrs.id ? String(sec.attrs.id).trim() : slugifyId(sec.heading);
    if (seenIds.has(elemId)) {
      errors.push({
        line: sec.line,
        heading: sec.heading,
        message: `Duplicate element id "${elemId}". Each section must have a unique @id.`,
      });
      return;
    }
    seenIds.add(elemId);

    // Parse body directives (@desc, @view_markdown, @child)
    let description = sec.attrs.desc ? String(sec.attrs.desc) : (sec.attrs.description ? String(sec.attrs.description) : '');
    let viewMarkdown: string | null = null;
    const children: ContainerChildElement[] = [];
    const contentLines: string[] = [];

    let inViewBlock = false;
    let viewBlockLines: string[] = [];
    let inChildReadonly = false;
    let childReadonlyLines: string[] = [];
    let pendingChildAttrs: Record<string, any> = {};
    let bodyInFence = false;

    for (let j = 0; j < sec.bodyLines.length; j++) {
      const bLine = sec.bodyLines[j];
      const bTrim = bLine.trim();

      if (/^(`{3,}|~{3,})/.test(bTrim)) {
        bodyInFence = !bodyInFence;
      }

      if (!bodyInFence) {
        if (inViewBlock) {
          if (/^<!--\s*@end_view_markdown\s*-->$/i.test(bTrim)) {
            viewMarkdown = viewBlockLines.join('\n').trim();
            inViewBlock = false;
            viewBlockLines = [];
          } else {
            viewBlockLines.push(bLine);
          }
          continue;
        }

        if (inChildReadonly) {
          if (/^<!--\s*@end_child\s*-->$/i.test(bTrim)) {
            children.push({
              id: pendingChildAttrs.id ? String(pendingChildAttrs.id) : `child_${children.length + 1}`,
              type: 'markdown_readonly',
              label: pendingChildAttrs.label ? String(pendingChildAttrs.label) : 'Note',
              content: childReadonlyLines.join('\n').trim(),
            });
            inChildReadonly = false;
            childReadonlyLines = [];
            pendingChildAttrs = {};
          } else {
            childReadonlyLines.push(bLine);
          }
          continue;
        }

        const descMatch = bTrim.match(/^<!--\s*@desc:\s*(.*?)\s*-->$/i);
        if (descMatch) {
          description = descMatch[1].trim();
          continue;
        }

        if (/^<!--\s*@view_markdown\s*-->$/i.test(bTrim)) {
          inViewBlock = true;
          viewBlockLines = [];
          continue;
        }

        const childMatch = bTrim.match(/^<!--\s*@child\s+([^>]*?)\s*-->$/i);
        if (childMatch) {
          const cAttrs = parseDirectiveAttributes(childMatch[1]);
          const cType = String(cAttrs.type || 'key_value').toLowerCase() as ContainerChildType;
          if (!VALID_CHILD_TYPES.has(cType)) {
            warnings.push(`Line ${sec.line + j + 1}: Unknown @child type "${cType}" in "${sec.heading}", defaulting to "key_value".`);
          }
          const finalType: ContainerChildType = VALID_CHILD_TYPES.has(cType) ? cType : 'key_value';
          if (finalType === 'markdown_readonly' && !cAttrs.content) {
            inChildReadonly = true;
            pendingChildAttrs = cAttrs;
            childReadonlyLines = [];
          } else {
            const childKey = cAttrs.key ? String(cAttrs.key).trim() : (cAttrs.label ? String(cAttrs.label).trim() : `Field ${children.length + 1}`);
            children.push({
              id: cAttrs.id ? String(cAttrs.id).trim() : slugifyId(childKey),
              type: finalType,
              key: finalType === 'key_value' ? childKey : undefined,
              label: cAttrs.label ? String(cAttrs.label).trim() : childKey,
              description: cAttrs.description ? String(cAttrs.description).trim() : undefined,
              placeholder: cAttrs.placeholder ? String(cAttrs.placeholder).trim() : undefined,
              content: cAttrs.content !== undefined ? String(cAttrs.content) : undefined,
              default_value: cAttrs.default !== undefined ? String(cAttrs.default) : undefined,
            });
          }
          continue;
        }
      }

      contentLines.push(bLine);
    }

    const bodyContent = contentLines.join('\n').trim();
    const options: string[] | null = Array.isArray(sec.attrs.options)
      ? sec.attrs.options.map((o: any) => String(o).trim()).filter(Boolean)
      : null;

    if (fieldType === 'select' && (!options || options.length === 0)) {
      errors.push({
        line: sec.line,
        heading: sec.heading,
        message: `Select element "${sec.heading}" must define options (e.g., options: [Option A, Option B]).`,
      });
      return;
    }

    let defaultValue: any = sec.attrs.default !== undefined ? String(sec.attrs.default) : '';
    if (fieldType === 'pure_markdown') {
      defaultValue = bodyContent || (viewMarkdown || '');
      if (!viewMarkdown && bodyContent) {
        viewMarkdown = bodyContent;
      }
    } else if (fieldType === 'checklist') {
      if (bodyContent) {
        defaultValue = bodyContent;
      }
    } else if (fieldType === 'code') {
      const fenceMatch = bodyContent.match(/^```[^\n]*\n([\s\S]*?)\n?```$/);
      defaultValue = fenceMatch ? fenceMatch[1] : bodyContent;
    } else if (fieldType === 'callout' || fieldType === 'markdown' || fieldType === 'short_text') {
      if (!defaultValue && bodyContent) {
        defaultValue = bodyContent;
      }
    } else if (isIterativeType(fieldType)) {
      const finalChildren =
        children.length > 0
          ? children
          : [
              { id: 'reason', type: 'key_value' as const, key: 'Reason', label: 'Reason', description: 'Explanation or root cause', placeholder: 'Enter reason...' },
              { id: 'todo', type: 'key_value' as const, key: 'Todo', label: 'Todo', description: 'Action items to be taken', placeholder: 'Enter action items...' },
              { id: 'response', type: 'key_value' as const, key: 'Response', label: 'Response', description: 'Observed outcome or response', placeholder: 'Enter response...' },
            ];
      if (children.length === 0) {
        warnings.push(`Section "${sec.heading}" (${fieldType}) has no @child directives; defaulted to Reason/Todo/Response.`);
      }
      const values: Record<string, string> = {};
      for (const c of finalChildren) {
        if (c.type === 'key_value') {
          values[c.key || c.id] = c.default_value || '';
        } else if (c.type === 'markdown_text') {
          values[c.id] = c.default_value || '';
        }
      }
      defaultValue = [
        {
          id: 'iter_1',
          iteration_number: 1,
          title: 'Iteration #1',
          values,
        },
      ];

      elements.push({
        id: elemId,
        label: sec.heading,
        description,
        field_type: fieldType,
        level: sec.level,
        placeholder: sec.attrs.placeholder ? String(sec.attrs.placeholder) : 'Add an iteration cycle',
        default_value: defaultValue,
        required: Boolean(sec.attrs.required),
        order: idx,
        options: null,
        view_markdown: viewMarkdown,
        container_children: finalChildren,
        iteration_fields: finalChildren
          .filter((c) => c.type === 'key_value')
          .map((c) => ({
            id: c.id,
            key: c.key || c.label || c.id,
            label: c.label,
            description: c.description,
            placeholder: c.placeholder,
            default_value: c.default_value,
          })),
      });
      return;
    }

    elements.push({
      id: elemId,
      label: sec.heading,
      description,
      field_type: fieldType,
      level: sec.level,
      placeholder: sec.attrs.placeholder ? String(sec.attrs.placeholder) : '',
      default_value: defaultValue,
      required: Boolean(sec.attrs.required),
      order: idx,
      options,
      view_markdown: viewMarkdown,
      iteration_fields: null,
      container_children: null,
    });
  });

  if (!fm.title) {
    warnings.push('Frontmatter is missing "title"; please specify a template title before saving.');
  }

  return {
    valid: errors.length === 0,
    format: 'template_md',
    errors,
    warnings,
    template:
      errors.length === 0
        ? {
            title: fm.title ? String(fm.title).trim() : 'Untitled Template',
            description: fm.description ? String(fm.description).trim() : '',
            category: fm.category ? String(fm.category).trim() : 'General',
            icon: fm.icon ? String(fm.icon).trim() : 'file-text',
            tags: Array.isArray(fm.tags)
              ? fm.tags.map((t: any) => String(t).trim()).filter(Boolean)
              : [],
            document_elements: elements,
          }
        : null,
  };
}

/**
 * Serializes an existing Template into `.template.md` syntax for round-trip export.
 */
export function serializeTemplateToMarkdown(template: Template): string {
  const lines: string[] = [];
  lines.push('---');
  lines.push('schema_version: 1');
  lines.push(`title: ${JSON.stringify(template.title)}`);
  if (template.description) {
    lines.push(`description: ${JSON.stringify(template.description)}`);
  }
  lines.push(`category: ${JSON.stringify(template.category || 'General')}`);
  lines.push(`icon: ${JSON.stringify(template.icon || 'file-text')}`);
  if (template.tags && template.tags.length > 0) {
    lines.push(`tags: [${template.tags.join(', ')}]`);
  }
  lines.push('---');
  lines.push('');

  const sorted = [...(template.document_elements || [])].sort(
    (a, b) => (a.order ?? 0) - (b.order ?? 0)
  );

  for (const elem of sorted) {
    const hashes = '#'.repeat(Math.max(1, Math.min(elem.level || 1, 3)) + 1);
    const attrs: string[] = [`id: ${elem.id}`, `type: ${elem.field_type}`];
    if (elem.required) attrs.push('required: true');
    if (elem.options && elem.options.length > 0) {
      attrs.push(`options: [${elem.options.join(', ')}]`);
    }
    if (elem.placeholder) attrs.push(`placeholder: ${elem.placeholder}`);
    if (
      elem.field_type === 'select' &&
      typeof elem.default_value === 'string' &&
      elem.default_value.trim()
    ) {
      attrs.push(`default: ${elem.default_value.trim()}`);
    }

    lines.push(`${hashes} ${elem.label} <!-- @${attrs.join(' | ')} -->`);

    if (elem.description && elem.description.trim()) {
      lines.push(`<!-- @desc: ${elem.description.trim()} -->`);
    }

    if (elem.view_markdown && elem.view_markdown.trim() && elem.field_type !== 'pure_markdown') {
      lines.push('<!-- @view_markdown -->');
      lines.push(elem.view_markdown.trim());
      lines.push('<!-- @end_view_markdown -->');
    }

    if (isIterativeType(elem.field_type)) {
      const children: ContainerChildElement[] =
        elem.container_children && elem.container_children.length > 0
          ? elem.container_children
          : (elem.iteration_fields || []).map((f, idx) => ({
              id: f.id || `field_${idx + 1}`,
              type: 'key_value' as const,
              key: f.key,
              label: f.label || f.key,
              description: f.description,
              placeholder: f.placeholder,
              default_value: f.default_value,
            }));

      for (const child of children) {
        if (child.type === 'markdown_readonly') {
          lines.push(`<!-- @child type: markdown_readonly | id: ${child.id} | label: ${child.label || 'Note'} -->`);
          if (child.content) lines.push(child.content.trim());
          lines.push('<!-- @end_child -->');
        } else {
          const cAttrs: string[] = [`type: ${child.type}`, `id: ${child.id}`];
          if (child.key) cAttrs.push(`key: ${child.key}`);
          if (child.label && child.label !== child.key) cAttrs.push(`label: ${child.label}`);
          if (child.description) cAttrs.push(`description: ${child.description}`);
          if (child.placeholder) cAttrs.push(`placeholder: ${child.placeholder}`);
          if (child.default_value) cAttrs.push(`default: ${child.default_value}`);
          lines.push(`<!-- @child ${cAttrs.join(' | ')} -->`);
        }
      }
    } else if (elem.field_type === 'pure_markdown') {
      const text = (elem.view_markdown || String(elem.default_value || '')).trim();
      if (text) lines.push(text);
    } else if (elem.field_type === 'code' && typeof elem.default_value === 'string' && elem.default_value.trim()) {
      lines.push('```');
      lines.push(elem.default_value);
      lines.push('```');
    } else if (
      elem.field_type !== 'select' &&
      typeof elem.default_value === 'string' &&
      elem.default_value.trim()
    ) {
      lines.push(elem.default_value.trim());
    }

    lines.push('');
  }

  return lines.join('\n').trimEnd() + '\n';
}

/**
 * Generates a fillable blank Markdown form pre-stamped with `template_id` and `<!-- @elem: id -->`
 * anchors so users can fill locally (or via AI) and upload back deterministically.
 */
export function generateBlankDocumentForm(template: Template): string {
  const lines: string[] = [];
  lines.push('---');
  lines.push(`template_id: ${template.id}`);
  lines.push(`template_title: ${JSON.stringify(template.title)}`);
  lines.push('title: ""');
  lines.push('author: ""');
  lines.push('status: draft');
  lines.push('tags: []');
  lines.push('---');
  lines.push('');

  const sorted = [...(template.document_elements || [])].sort(
    (a, b) => (a.order ?? 0) - (b.order ?? 0)
  );

  for (const elem of sorted) {
    const hashes = '#'.repeat(Math.max(1, Math.min(elem.level || 1, 3)) + 1);
    lines.push(`${hashes} ${elem.label} <!-- @elem: ${elem.id} -->`);
    if (elem.description) {
      lines.push(`<!-- ${elem.required ? '[Required] ' : ''}${elem.description} -->`);
    }

    switch (elem.field_type) {
      case 'pure_markdown': {
        const text = (elem.view_markdown || String(elem.default_value || '')).trim();
        if (text) lines.push(text);
        break;
      }
      case 'select': {
        const opts = (elem.options || []).join(', ');
        if (opts) lines.push(`<!-- Allowed options: ${opts} -->`);
        lines.push(typeof elem.default_value === 'string' && elem.default_value ? elem.default_value : (elem.options?.[0] || ''));
        break;
      }
      case 'checklist': {
        lines.push('- [ ] Item 1');
        lines.push('- [ ] Item 2');
        break;
      }
      case 'code': {
        lines.push('```');
        lines.push('');
        lines.push('```');
        break;
      }
      case 'callout': {
        lines.push('> [!NOTE]');
        lines.push('> ');
        break;
      }
      case 'iteration_container':
      case 'iteration_group':
      case 'interactive_list':
      case 'repeatable_list': {
        const subHashes = '#'.repeat(Math.max(1, Math.min((elem.level || 1) + 1, 4)) + 1);
        const childHashes = '#'.repeat(Math.max(1, Math.min((elem.level || 1) + 2, 5)) + 1);
        lines.push('');
        lines.push(`${subHashes} Iteration #1`);
        const children =
          elem.container_children && elem.container_children.length > 0
            ? elem.container_children
            : (elem.iteration_fields || []).map((f, idx) => ({
                id: f.id || `field_${idx + 1}`,
                type: 'key_value' as const,
                key: f.key,
                label: f.label || f.key,
              }));
        for (const child of children) {
          if (child.type === 'key_value') {
            lines.push(`- **${child.key || child.label || child.id}:** `);
          } else if (child.type === 'markdown_text') {
            lines.push('');
            lines.push(`${childHashes} ${child.label || child.id}`);
            lines.push('');
          }
        }
        break;
      }
      default: {
        lines.push('');
        break;
      }
    }

    lines.push('');
  }

  return lines.join('\n').trimEnd() + '\n';
}
