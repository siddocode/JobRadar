import React from 'react';
import { Plus, Trash2, ArrowUp, ArrowDown, ExternalLink, Mail, Phone, Globe } from 'lucide-react';

const GithubIcon = ({ size = 12 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
    <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
  </svg>
);

const LinkedinIcon = ({ size = 12 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
    <path d="M13.6 1H2.4C1.6 1 1 1.6 1 2.4v11.2c0 .8.6 1.4 1.4 1.4h11.2c.8 0 1.4-.6 1.4-1.4V2.4c0-.8-.6-1.4-1.4-1.4zM5.3 13H3.2V6.3h2.1V13zM4.2 5.4c-.7 0-1.2-.5-1.2-1.2 0-.7.5-1.2 1.2-1.2.7 0 1.2.5 1.2 1.2 0 .7-.5 1.2-1.2 1.2zM13 13h-2.1V9.7c0-.8 0-1.8-1.1-1.8s-1.3.9-1.3 1.7V13H6.4V6.3h2v.9h.1c.3-.5 1-1.1 2-1.1 2.1 0 2.5 1.4 2.5 3.2V13z" />
  </svg>
);

function highlightKeywords(text, keywords = []) {
  if (!text || !keywords || keywords.length === 0) return text;
  const cleanKws = keywords.filter((k) => k && k.length >= 2);
  if (cleanKws.length === 0) return text;
  try {
    const pattern = new RegExp(
      `(${cleanKws.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`,
      'gi'
    );
    const parts = String(text).split(pattern);
    return parts.map((part, i) => {
      const isMatch = cleanKws.some((k) => k.toLowerCase() === part.toLowerCase());
      return isMatch ? (
        <mark key={i} className="cv-kw-highlight" title="Matched JD keyword">
          {part}
        </mark>
      ) : (
        <React.Fragment key={i}>{part}</React.Fragment>
      );
    });
  } catch {
    return text;
  }
}

function renderFormattedBullet(bullet, keywords = []) {
  const str = String(bullet || '');
  const colonMatch = str.match(/^([A-Za-z0-9 &/+#.-]{2,24}:)\s*(.+)$/);
  if (colonMatch) {
    return (
      <>
        <strong>{colonMatch[1]}</strong> {highlightKeywords(colonMatch[2], keywords)}
      </>
    );
  }
  return highlightKeywords(str, keywords);
}

function shortLinkLabel(link) {
  const url = String(link?.url || '').trim();
  const lbl = String(link?.label || '').trim();
  const isRaw = /^https?:\/\//i.test(lbl) || /^www\./i.test(lbl);
  if (link?.type === 'github' || /github\.com/i.test(url)) return !isRaw && lbl ? lbl : 'GitHub';
  if (link?.type === 'linkedin' || /linkedin\.com/i.test(url)) return !isRaw && lbl ? lbl : 'LinkedIn';
  if (link?.type === 'live') return !isRaw && lbl ? lbl : 'Live';
  if (!isRaw && lbl && lbl.length <= 28) return lbl;
  return url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');
}

/**
 * DynamicCvDocument
 * Publication-grade WYSIWYG preview & inline editor for any DynamicCv structure.
 * Preserves the exact section order, headings, layout types, hyperlinks, and Style DNA.
 */
export default function DynamicCvDocument({
  cv,
  onChange,
  isEditing = false,
  matchedKeywords = []
}) {
  if (!cv) return null;

  const style = cv.styleProfile || {};
  const isSans = style.fontCategory === 'modern-sans';
  const align = style.headerAlignment === 'left' ? 'left' : 'center';
  const useIcons = (style.linkDisplay ?? 'icons') === 'icons';

  const updateHeader = (field, val) => {
    if (!onChange) return;
    onChange({
      ...cv,
      header: { ...(cv.header || {}), [field]: val }
    });
  };

  const updateSection = (sIdx, patch) => {
    if (!onChange) return;
    const nextSections = (cv.sections || []).map((s, idx) =>
      idx === sIdx ? { ...s, ...patch } : s
    );
    onChange({ ...cv, sections: nextSections });
  };

  const moveSection = (sIdx, dir) => {
    if (!onChange) return;
    const target = sIdx + dir;
    if (target < 0 || target >= (cv.sections || []).length) return;
    const copy = [...cv.sections];
    const [item] = copy.splice(sIdx, 1);
    copy.splice(target, 0, item);
    onChange({ ...cv, sections: copy });
  };

  const updateSkillLine = (sIdx, slIdx, field, val) => {
    const sec = cv.sections[sIdx];
    const nextLines = (sec.skillLines || []).map((sl, i) =>
      i === slIdx ? { ...sl, [field]: val } : sl
    );
    updateSection(sIdx, { skillLines: nextLines });
  };

  const addSkillLine = (sIdx) => {
    const sec = cv.sections[sIdx];
    updateSection(sIdx, {
      skillLines: [...(sec.skillLines || []), { category: 'Category', items: '' }]
    });
  };

  const removeSkillLine = (sIdx, slIdx) => {
    const sec = cv.sections[sIdx];
    updateSection(sIdx, {
      skillLines: (sec.skillLines || []).filter((_, i) => i !== slIdx)
    });
  };

  const updateEntry = (sIdx, eIdx, patch) => {
    const sec = cv.sections[sIdx];
    const nextEntries = (sec.entries || []).map((e, i) =>
      i === eIdx ? { ...e, ...patch } : e
    );
    updateSection(sIdx, { entries: nextEntries });
  };

  const addEntry = (sIdx) => {
    const sec = cv.sections[sIdx];
    updateSection(sIdx, {
      entries: [
        ...(sec.entries || []),
        {
          id: `entry-${Date.now()}`,
          title: 'New Title',
          subtitle: '',
          dateRange: '',
          links: [],
          bullets: ['Describe your impact and technologies used.']
        }
      ]
    });
  };

  const removeEntry = (sIdx, eIdx) => {
    const sec = cv.sections[sIdx];
    updateSection(sIdx, {
      entries: (sec.entries || []).filter((_, i) => i !== eIdx)
    });
  };

  const updateBullet = (sIdx, eIdx, bIdx, val) => {
    const entry = cv.sections[sIdx].entries[eIdx];
    const nextBullets = (entry.bullets || []).map((b, i) => (i === bIdx ? val : b));
    updateEntry(sIdx, eIdx, { bullets: nextBullets });
  };

  const addBullet = (sIdx, eIdx) => {
    const entry = cv.sections[sIdx].entries[eIdx];
    updateEntry(sIdx, eIdx, { bullets: [...(entry.bullets || []), ''] });
  };

  const removeBullet = (sIdx, eIdx, bIdx) => {
    const entry = cv.sections[sIdx].entries[eIdx];
    updateEntry(sIdx, eIdx, {
      bullets: (entry.bullets || []).filter((_, i) => i !== bIdx)
    });
  };

  return (
    <div className={`dcv-paper ${isSans ? 'font-sans' : 'font-serif'} align-${align}`}>
      {/* Header */}
      <header className="dcv-header">
        {isEditing ? (
          <div className="dcv-edit-header-box">
            <input
              type="text"
              className="dcv-input dcv-input-name"
              value={cv.header?.fullName || ''}
              onChange={(e) => updateHeader('fullName', e.target.value)}
              placeholder="Full Name"
            />
            <input
              type="text"
              className="dcv-input dcv-input-sub"
              value={cv.header?.subtitle || ''}
              onChange={(e) => updateHeader('subtitle', e.target.value)}
              placeholder="Professional Headline / Role Subtitle (optional)"
            />
            <div className="dcv-edit-contact-row">
              <input
                type="text"
                className="dcv-input"
                value={cv.header?.email || ''}
                onChange={(e) => updateHeader('email', e.target.value)}
                placeholder="Email"
              />
              <input
                type="text"
                className="dcv-input"
                value={cv.header?.phone || ''}
                onChange={(e) => updateHeader('phone', e.target.value)}
                placeholder="Phone"
              />
              <input
                type="text"
                className="dcv-input"
                value={cv.header?.location || ''}
                onChange={(e) => updateHeader('location', e.target.value)}
                placeholder="Location (e.g. Bengaluru, India)"
              />
            </div>
          </div>
        ) : (
          <>
            <h1 className="dcv-name">{cv.header?.fullName || 'Candidate Name'}</h1>
            {cv.header?.subtitle?.trim() && (
              <p className="dcv-subtitle">{cv.header.subtitle}</p>
            )}
            <div className="dcv-contacts">
              {cv.header?.email && (
                <a className="dcv-contact-item" href={`mailto:${cv.header.email}`}>
                  {useIcons && <Mail size={12} />}
                  <span>{cv.header.email}</span>
                </a>
              )}
              {cv.header?.phone && (
                <span className="dcv-contact-item">
                  {useIcons && <Phone size={12} />}
                  <span>{cv.header.phone}</span>
                </span>
              )}
              {cv.header?.location && (
                <span className="dcv-contact-item">
                  <span>{cv.header.location}</span>
                </span>
              )}
              {(cv.header?.links || []).filter((l) => l?.url).map((link, i) => {
                const isGh = link.type === 'github' || /github\.com/i.test(link.url);
                const isLi = link.type === 'linkedin' || /linkedin\.com/i.test(link.url);
                const href = /^https?:\/\//i.test(link.url) ? link.url : `https://${link.url}`;
                return (
                  <a key={i} className="dcv-contact-item" href={href} target="_blank" rel="noopener noreferrer">
                    {useIcons && (isGh ? <GithubIcon size={12} /> : isLi ? <LinkedinIcon size={12} /> : <Globe size={12} />)}
                    <span>{shortLinkLabel(link)}</span>
                  </a>
                );
              })}
            </div>
          </>
        )}
      </header>

      {/* Sections */}
      <div className="dcv-sections">
        {(cv.sections || []).map((sec, sIdx) => {
          const isProject = sec.canonicalType === 'PROJECTS';
          const sep = isProject ? ' — ' : ', ';

          return (
            <section key={sec.id || sIdx} className="dcv-section">
              <div className="dcv-section-heading-row">
                {isEditing ? (
                  <>
                    <input
                      type="text"
                      className="dcv-input dcv-input-heading"
                      value={sec.heading || ''}
                      onChange={(e) => updateSection(sIdx, { heading: e.target.value })}
                    />
                    <div className="dcv-sec-controls">
                      <button
                        type="button"
                        className="dcv-icon-btn"
                        onClick={() => moveSection(sIdx, -1)}
                        disabled={sIdx === 0}
                        title="Move section up"
                      >
                        <ArrowUp size={12} />
                      </button>
                      <button
                        type="button"
                        className="dcv-icon-btn"
                        onClick={() => moveSection(sIdx, 1)}
                        disabled={sIdx === cv.sections.length - 1}
                        title="Move section down"
                      >
                        <ArrowDown size={12} />
                      </button>
                    </div>
                  </>
                ) : (
                  <h2 className="dcv-section-heading">{sec.heading}</h2>
                )}
              </div>

              {/* Text section (Summary) */}
              {sec.layoutType === 'text' && (
                isEditing ? (
                  <textarea
                    className="dcv-textarea"
                    rows={3}
                    value={sec.text || ''}
                    onChange={(e) => updateSection(sIdx, { text: e.target.value })}
                  />
                ) : (
                  <p className="dcv-summary-text">{highlightKeywords(sec.text, matchedKeywords)}</p>
                )
              )}

              {/* Skills section */}
              {sec.layoutType === 'skills' && (
                <div className="dcv-skills-list">
                  {(sec.skillLines || []).map((sl, slIdx) =>
                    isEditing ? (
                      <div key={slIdx} className="dcv-skill-edit-row">
                        <input
                          type="text"
                          className="dcv-input dcv-skill-cat"
                          value={sl.category || ''}
                          onChange={(e) => updateSkillLine(sIdx, slIdx, 'category', e.target.value)}
                          placeholder="Category"
                        />
                        <input
                          type="text"
                          className="dcv-input dcv-skill-items"
                          value={sl.items || ''}
                          onChange={(e) => updateSkillLine(sIdx, slIdx, 'items', e.target.value)}
                          placeholder="React, TypeScript, Node.js..."
                        />
                        <button
                          type="button"
                          className="dcv-icon-btn danger"
                          onClick={() => removeSkillLine(sIdx, slIdx)}
                          title="Remove skill line"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    ) : (
                      <div key={slIdx} className="dcv-skill-line">
                        {sl.category && <strong>{sl.category}: </strong>}
                        <span>{highlightKeywords(sl.items, matchedKeywords)}</span>
                      </div>
                    )
                  )}
                  {isEditing && (
                    <button type="button" className="dcv-add-btn" onClick={() => addSkillLine(sIdx)}>
                      <Plus size={12} /> Add Skill Category
                    </button>
                  )}
                </div>
              )}

              {/* Entries section (Experience, Projects, Education, etc.) */}
              {sec.layoutType === 'entries' && (
                <div className="dcv-entries-list">
                  {(sec.entries || []).map((entry, eIdx) => (
                    <div key={entry.id || eIdx} className="dcv-entry">
                      {isEditing ? (
                        <div className="dcv-entry-edit-box">
                          <div className="dcv-entry-edit-top">
                            <input
                              type="text"
                              className="dcv-input"
                              value={entry.title || ''}
                              onChange={(e) => updateEntry(sIdx, eIdx, { title: e.target.value })}
                              placeholder="Title / Role / Project"
                            />
                            <input
                              type="text"
                              className="dcv-input"
                              value={entry.subtitle || ''}
                              onChange={(e) => updateEntry(sIdx, eIdx, { subtitle: e.target.value })}
                              placeholder="Company / Tagline / Degree"
                            />
                            <input
                              type="text"
                              className="dcv-input dcv-input-date"
                              value={entry.dateRange || ''}
                              onChange={(e) => updateEntry(sIdx, eIdx, { dateRange: e.target.value })}
                              placeholder="Dates"
                            />
                            <button
                              type="button"
                              className="dcv-icon-btn danger"
                              onClick={() => removeEntry(sIdx, eIdx)}
                              title="Delete entry"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                          <div className="dcv-bullets-edit-list">
                            {(entry.bullets || []).map((b, bIdx) => (
                              <div key={bIdx} className="dcv-bullet-edit-row">
                                <span className="dcv-bullet-dot">•</span>
                                <textarea
                                  className="dcv-textarea dcv-bullet-textarea"
                                  rows={2}
                                  value={b}
                                  onChange={(e) => updateBullet(sIdx, eIdx, bIdx, e.target.value)}
                                />
                                <button
                                  type="button"
                                  className="dcv-icon-btn danger"
                                  onClick={() => removeBullet(sIdx, eIdx, bIdx)}
                                  title="Remove bullet"
                                >
                                  <Trash2 size={12} />
                                </button>
                              </div>
                            ))}
                            <button
                              type="button"
                              className="dcv-add-btn"
                              onClick={() => addBullet(sIdx, eIdx)}
                            >
                              <Plus size={12} /> Add Bullet
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="dcv-entry-header">
                            <div className="dcv-entry-title">
                              {entry.title}
                              {entry.subtitle?.trim() ? `${sep}${entry.subtitle}` : ''}
                            </div>
                            <div className="dcv-entry-right">
                              {entry.dateRange && <span className="dcv-entry-date">{entry.dateRange}</span>}
                              {(entry.links || []).filter((l) => l?.url).map((lk, li) => {
                                const href = /^https?:\/\//i.test(lk.url) ? lk.url : `https://${lk.url}`;
                                const isGh = lk.type === 'github' || /github\.com/i.test(lk.url);
                                return (
                                  <a
                                    key={li}
                                    href={href}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="dcv-entry-link"
                                    title={shortLinkLabel(lk)}
                                  >
                                    {useIcons ? (
                                      isGh ? <GithubIcon size={12} /> : <ExternalLink size={12} />
                                    ) : (
                                      <span>{shortLinkLabel(lk)}</span>
                                    )}
                                  </a>
                                );
                              })}
                            </div>
                          </div>
                          {(entry.bullets || []).length > 0 && (
                            <ul className="dcv-entry-bullets">
                              {entry.bullets.map((b, bIdx) => (
                                <li key={bIdx}>{renderFormattedBullet(b, matchedKeywords)}</li>
                              ))}
                            </ul>
                          )}
                        </>
                      )}
                    </div>
                  ))}
                  {isEditing && (
                    <button type="button" className="dcv-add-btn" onClick={() => addEntry(sIdx)}>
                      <Plus size={12} /> Add Entry to {sec.heading}
                    </button>
                  )}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
