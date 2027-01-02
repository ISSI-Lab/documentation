import React, { useState } from 'react';
import {
  HelpCircle,
  Building2,
  Users,
  FolderKanban,
  LayoutTemplate,
  FileText,
  Send,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  Clock,
  RotateCcw,
  User as UserIcon,
  Lock,
  Layers,
  Shield,
  MessageSquare,
  Copy,
  FileCode,
  Sparkles,
  BookOpen,
} from 'lucide-react';
import { User } from '../../types';

interface HelpPageProps {
  currentUser: User | null;
  onNavigate: (view: string) => void;
}

type HelpSectionId =
  | 'overview'
  | 'organizations'
  | 'projects'
  | 'templates'
  | 'documents'
  | 'submissions';

export const HelpPage: React.FC<HelpPageProps> = ({ currentUser, onNavigate }) => {
  const [activeSection, setActiveSection] = useState<HelpSectionId>('overview');

  const navItems: { id: HelpSectionId; label: string; icon: React.ReactNode }[] = [
    { id: 'overview', label: 'How It All Connects', icon: <Layers className="w-3.5 h-3.5" /> },
    { id: 'organizations', label: 'Organizations & Teams', icon: <Building2 className="w-3.5 h-3.5" /> },
    { id: 'projects', label: 'Projects', icon: <FolderKanban className="w-3.5 h-3.5" /> },
    { id: 'templates', label: 'Templates', icon: <LayoutTemplate className="w-3.5 h-3.5" /> },
    { id: 'documents', label: 'Documents & Formats', icon: <FileText className="w-3.5 h-3.5" /> },
    { id: 'submissions', label: 'Submissions & Review', icon: <Send className="w-3.5 h-3.5" /> },
  ];

  const scrollToSection = (id: HelpSectionId) => {
    setActiveSection(id);
    const el = document.getElementById(`help-${id}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div className="flex items-start sm:items-center space-x-3">
          <button
            type="button"
            onClick={() => onNavigate(currentUser ? 'home' : 'templates')}
            className="p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer border border-slate-200"
            title="Go Back"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200 inline-flex items-center gap-1">
                <BookOpen className="w-3 h-3" /> Documentation
              </span>
              <span className="text-xs text-slate-400">&bull;</span>
              <span className="text-xs text-slate-500 font-medium">User Guide</span>
            </div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight mt-0.5 flex items-center gap-2">
              <HelpCircle className="w-6 h-6 text-indigo-600" />
              DocForge Help &amp; Workflow Guide
            </h1>
            <p className="text-sm text-slate-500 mt-1 max-w-3xl">
              Learn how Organizations, Teams, Projects, Templates, Documents, and Submissions connect—and how to author, collaborate on, submit, and review deliverables.
            </p>
          </div>
        </div>
      </div>

      {/* Quick Jump Navigation */}
      <div className="flex flex-wrap gap-2">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => scrollToSection(item.id)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
              activeSection === item.id
                ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50 hover:border-slate-300'
            }`}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      {/* Section 1: Overview & Relationships */}
      <section
        id="help-overview"
        className="scroll-mt-24 bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs space-y-5"
      >
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Layers className="w-5 h-5 text-indigo-600" />
            1. How Everything Connects
          </h2>
          <p className="text-xs text-slate-600 mt-1 leading-relaxed max-w-3xl">
            Every workspace in DocForge follows a clear hierarchy. Setting up the top layers once lets you reuse templates and teams across multiple projects and deliverables.
          </p>
        </div>

        {/* Flow Diagram */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-stretch">
          {[
            {
              step: '1',
              title: 'Organization',
              desc: 'Your private workspace or a shared group with members.',
              icon: <Building2 className="w-4 h-4 text-slate-700" />,
              color: 'bg-slate-50 border-slate-200',
            },
            {
              step: '2',
              title: 'Team / Members',
              desc: 'Reusable squads or direct individual member lists.',
              icon: <Users className="w-4 h-4 text-indigo-600" />,
              color: 'bg-indigo-50/70 border-indigo-200',
            },
            {
              step: '3',
              title: 'Project',
              desc: 'Links either a Team or individual members to deliverables.',
              icon: <FolderKanban className="w-4 h-4 text-amber-600" />,
              color: 'bg-amber-50/70 border-amber-200',
            },
            {
              step: '4',
              title: 'Template',
              desc: 'Reusable blueprint used to create consistent documents.',
              icon: <LayoutTemplate className="w-4 h-4 text-emerald-600" />,
              color: 'bg-emerald-50/70 border-emerald-200',
            },
            {
              step: '5',
              title: 'Document',
              desc: 'Actual working doc or submittable deliverable spec.',
              icon: <FileText className="w-4 h-4 text-blue-600" />,
              color: 'bg-blue-50/70 border-blue-200',
            },
            {
              step: '6',
              title: 'Submission',
              desc: 'Individual or team copy submitted for creator review.',
              icon: <Send className="w-4 h-4 text-purple-600" />,
              color: 'bg-purple-50/70 border-purple-200',
            },
          ].map((item, idx, arr) => (
            <div key={item.step} className="relative flex items-stretch">
              <div className={`w-full rounded-xl border p-3.5 flex flex-col gap-1.5 ${item.color}`}>
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                    Step {item.step}
                  </span>
                  {item.icon}
                </div>
                <div className="text-sm font-bold text-slate-900">{item.title}</div>
                <p className="text-[11px] text-slate-600 leading-relaxed">{item.desc}</p>
              </div>
              {idx < arr.length - 1 && (
                <ArrowRight className="hidden lg:block w-4 h-4 text-slate-300 absolute -right-3 top-1/2 -translate-y-1/2 z-10 bg-white rounded-full" />
              )}
            </div>
          ))}
        </div>

        <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-4 text-xs text-slate-700 leading-relaxed">
          <strong className="text-slate-900">Quick mental model:</strong> An{' '}
          <strong>Organization</strong> owns your <strong>Teams</strong> and <strong>Projects</strong>.
          Each <strong>Project</strong> holds <strong>Documents</strong> (often created from{' '}
          <strong>Templates</strong>). If a document is marked <em>submittable</em>, participants
          work on their own isolated copy (personal or team) and turn it in as a{' '}
          <strong>Submission</strong> reviewed in the <strong>Submissions Hub</strong>.
        </div>
      </section>

      {/* Section 2: Organizations & Teams */}
      <section
        id="help-organizations"
        className="scroll-mt-24 bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs space-y-4"
      >
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Building2 className="w-5 h-5 text-indigo-600" />
            2. Organizations &amp; Teams
          </h2>
          {currentUser && (
            <button
              type="button"
              onClick={() => onNavigate('teams')}
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-1 cursor-pointer"
            >
              Open Team <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="border border-emerald-200 bg-emerald-50/40 rounded-xl p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-sm font-bold text-emerald-900">
              <Lock className="w-4 h-4 text-emerald-600" />
              Personal Workspace
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Every account has one private workspace (<code>username_workspace</code>). Only you can see it. Great for personal notes, uploads, and drafts before moving or copying them to a shared organization.
            </p>
          </div>

          <div className="border border-indigo-200 bg-indigo-50/40 rounded-xl p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-sm font-bold text-indigo-900">
              <Building2 className="w-4 h-4 text-indigo-600" />
              Shared Organization
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              A collaborative space others can join using a <strong>Join Token</strong>. The <strong>Organization Creator</strong> manages teams, projects, and join tokens. <strong>Members</strong> view staffing and work on documents/submissions.
            </p>
          </div>

          <div className="border border-slate-200 bg-slate-50 rounded-xl p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Users className="w-4 h-4 text-indigo-600" />
              Reusable Team (Squads)
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Define a <strong>Team</strong> inside a shared organization, add functional squads (e.g., Frontend, Backend), and assign members as <em>lead</em> or <em>member</em>. Reuse or clone the same Team across multiple projects.
            </p>
          </div>
        </div>
      </section>

      {/* Section 3: Projects */}
      <section
        id="help-projects"
        className="scroll-mt-24 bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs space-y-4"
      >
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <FolderKanban className="w-5 h-5 text-amber-600" />
            3. Projects (Types &amp; Permissions)
          </h2>
          {currentUser && (
            <button
              type="button"
              onClick={() => onNavigate('projects')}
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-1 cursor-pointer"
            >
              Open Projects <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <p className="text-xs text-slate-600 leading-relaxed">
          Each project uses <strong>one</strong> mutually exclusive association mode (no hybrid team + individual staffing). This keeps permissions and submissions unambiguous:
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="border border-blue-200 bg-blue-50/40 rounded-xl p-4 space-y-2">
            <div className="flex items-center gap-2 text-sm font-bold text-blue-900">
              <Users className="w-4 h-4 text-blue-600" />
              Team Project
            </div>
            <ul className="text-xs text-slate-700 space-y-1.5 list-disc list-inside leading-relaxed">
              <li>Staffed via a reusable <strong>Team</strong> (squads &amp; leads).</li>
              <li>Supports <strong>both</strong> Personal and Team Shared documents.</li>
              <li>Supports <strong>both</strong> Individual and Team submissions.</li>
            </ul>
          </div>

          <div className="border border-purple-200 bg-purple-50/40 rounded-xl p-4 space-y-2">
            <div className="flex items-center gap-2 text-sm font-bold text-purple-900">
              <UserIcon className="w-4 h-4 text-purple-600" />
              Individual Project
            </div>
            <ul className="text-xs text-slate-700 space-y-1.5 list-disc list-inside leading-relaxed">
              <li>Staffed directly by individual organization members (no squads).</li>
              <li>Strictly limited to <strong>Personal</strong> documents.</li>
              <li>All submissions are <strong>Individual</strong> deliverables.</li>
            </ul>
          </div>
        </div>

        <div className="flex flex-wrap items-start gap-4 bg-slate-50 border border-slate-200/80 rounded-xl p-4 text-xs text-slate-700">
          <div className="flex items-center gap-1.5 font-semibold text-slate-900 shrink-0">
            <Shield className="w-4 h-4 text-amber-600" />
            Document Creation Permissions:
          </div>
          <div className="space-y-1">
            <div>
              <strong>All Members:</strong> Any assigned member can create new documents inside the project.
            </div>
            <div>
              <strong>Creator Only:</strong> Only the Organization/Project Creator can create master documents (members still edit and submit their own copies of submittable docs).
            </div>
          </div>
        </div>
      </section>

      {/* Section 4: Templates */}
      <section
        id="help-templates"
        className="scroll-mt-24 bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs space-y-4"
      >
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <LayoutTemplate className="w-5 h-5 text-emerald-600" />
            4. Templates
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('templates')}
            className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-1 cursor-pointer"
          >
            Browse Templates <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <p className="text-xs text-slate-600 leading-relaxed max-w-3xl">
          Templates are reusable blueprints that define a document&apos;s structure—headings, view-only instructions, form fields, repeatable lists, iteration groups, and checklists. When you create a document from a template, DocForge automatically builds the editor from that schema.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="border border-slate-200 rounded-xl p-4 space-y-1.5">
            <div className="font-bold text-slate-900">Visibility Scopes</div>
            <p className="text-slate-600 leading-relaxed">
              <strong>Public</strong> (available to everyone), <strong>Personal</strong> (only you), or <strong>Organization</strong> (shared inside your organization).
            </p>
          </div>
          <div className="border border-slate-200 rounded-xl p-4 space-y-1.5">
            <div className="font-bold text-slate-900 flex items-center gap-1.5">
              <FileCode className="w-3.5 h-3.5 text-emerald-600" />
              Markdown &amp; LaTeX
            </div>
            <p className="text-slate-600 leading-relaxed">
              Build structured Markdown templates (ADRs, PRDs, Postmortems, specs) or multi-file LaTeX templates.
            </p>
          </div>
          <div className="border border-slate-200 rounded-xl p-4 space-y-1.5">
            <div className="font-bold text-slate-900 flex items-center gap-1.5">
              <Copy className="w-3.5 h-3.5 text-indigo-600" />
              Copy Across Orgs
            </div>
            <p className="text-slate-600 leading-relaxed">
              Creators can duplicate an existing template into any other organization they created to reuse proven structures.
            </p>
          </div>
        </div>
      </section>

      {/* Section 5: Documents & Working on Them */}
      <section
        id="help-documents"
        className="scroll-mt-24 bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs space-y-4"
      >
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <FileText className="w-5 h-5 text-blue-600" />
            5. Documents &amp; How to Work on Them
          </h2>
          {currentUser && (
            <button
              type="button"
              onClick={() => onNavigate('documents')}
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-1 cursor-pointer"
            >
              Open Documents <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="border border-slate-200 rounded-xl p-4 space-y-2">
            <div className="font-bold text-slate-900 text-sm">Personal vs. Shared Documents</div>
            <p className="text-slate-600 leading-relaxed">
              <strong>Personal Documents</strong> are owned and edited by one user. On a submittable personal document, each participant gets their own isolated copy automatically so they never overwrite the creator&apos;s master prompt.
            </p>
            <p className="text-slate-600 leading-relaxed">
              <strong>Shared Documents</strong> are only available inside <strong>Team Projects</strong>. Every team assigned to the project shares one isolated team copy where all squad members collaborate together.
            </p>
          </div>

          <div className="border border-slate-200 rounded-xl p-4 space-y-2">
            <div className="font-bold text-slate-900 text-sm">Supported Formats</div>
            <ul className="text-slate-600 space-y-1.5 list-disc list-inside leading-relaxed">
              <li><strong>Structured Markdown:</strong> Template-driven forms compiled into clean Markdown.</li>
              <li><strong>LaTeX Projects:</strong> Multi-file <code>.tex</code> / <code>.zip</code> authoring with versions.</li>
              <li><strong>Word (<code>.docx</code>):</strong> Rich paginated editing backed by real <code>.docx</code> files.</li>
              <li><strong>PDF Studio:</strong> Annotate, highlight, draw, add notes, and manage pages.</li>
              <li><strong>Freeform Markdown (<code>.md</code>):</strong> Direct raw Markdown file editing.</li>
            </ul>
            <p className="text-[11px] text-slate-500 pt-1">
              Tip: Uploaded files start in your private Personal Workspace and can be moved or copied into a shared organization or project later.
            </p>
          </div>
        </div>
      </section>

      {/* Section 6: Submissions & Review */}
      <section
        id="help-submissions"
        className="scroll-mt-24 bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs space-y-5"
      >
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Send className="w-5 h-5 text-blue-600" />
            6. Submissions &amp; Review Workflow
          </h2>
          {currentUser && (
            <button
              type="button"
              onClick={() => onNavigate('submissions')}
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-1 cursor-pointer"
            >
              Open Submissions Hub <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Types */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="border border-purple-200 bg-purple-50/40 rounded-xl p-4 flex items-start gap-2.5">
            <UserIcon className="w-4 h-4 text-purple-600 flex-shrink-0 mt-0.5" />
            <div className="text-xs leading-relaxed">
              <div className="font-bold text-purple-900">Individual Deliverable (Personal)</div>
              <p className="text-slate-600 mt-0.5">
                Submitted by one participant for their own work. Available on both Team and Individual projects.
              </p>
            </div>
          </div>
          <div className="border border-blue-200 bg-blue-50/40 rounded-xl p-4 flex items-start gap-2.5">
            <Users className="w-4 h-4 text-blue-600 flex-shrink-0 mt-0.5" />
            <div className="text-xs leading-relaxed">
              <div className="font-bold text-blue-900">Team Deliverable (Shared)</div>
              <p className="text-slate-600 mt-0.5">
                Collaboratively edited and submitted on behalf of a team/squad. Only available on Team projects.
              </p>
            </div>
          </div>
        </div>

        {/* Statuses */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="border border-amber-200 bg-amber-50/60 rounded-xl p-3 flex items-start gap-2">
            <RotateCcw className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-amber-900">Draft</div>
              <p className="text-slate-600 mt-0.5">Working copy not yet submitted, or returned by the creator for revisions.</p>
            </div>
          </div>
          <div className="border border-blue-200 bg-blue-50/60 rounded-xl p-3 flex items-start gap-2">
            <Clock className="w-4 h-4 text-blue-600 flex-shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-blue-900">Awaiting Review</div>
              <p className="text-slate-600 mt-0.5">Formally submitted and queued for the creator to inspect and comment on.</p>
            </div>
          </div>
          <div className="border border-emerald-200 bg-emerald-50/60 rounded-xl p-3 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-emerald-900">Reviewed</div>
              <p className="text-slate-600 mt-0.5">Checked and marked complete by the creator.</p>
            </div>
          </div>
        </div>

        {/* Step-by-step guides */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2">
            <div className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-indigo-600" />
              How to Work On &amp; Submit (Participant)
            </div>
            <ol className="list-decimal list-inside space-y-1.5 text-slate-700 leading-relaxed">
              <li>Switch to the right <strong>Organization</strong> from the top navbar.</li>
              <li>Open <strong>Documents</strong> and select the submittable deliverable.</li>
              <li>Editing automatically opens your <strong>personal copy</strong> (or shared <strong>team copy</strong>) pre-filled from the creator&apos;s spec.</li>
              <li>Complete your work and save—changes stay isolated from other participants and teams.</li>
              <li>Click <strong>Submit</strong> when ready. Track status and feedback in <strong>Submissions Hub &rarr; My Submissions</strong>.</li>
            </ol>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2">
            <div className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
              <MessageSquare className="w-4 h-4 text-blue-600" />
              How to Review Submissions (Creator)
            </div>
            <ol className="list-decimal list-inside space-y-1.5 text-slate-700 leading-relaxed">
              <li>Open <strong>Submissions Hub</strong> from the bottom of the <strong>Work</strong> menu.</li>
              <li>Select <strong>Creator Review</strong> and filter by Organization, Project, Document, or Status.</li>
              <li>Click any row in the roster to inspect the compiled deliverable.</li>
              <li>Add timestamped feedback comments to communicate with the participant or team.</li>
              <li>Click <strong>Mark as Reviewed</strong> when complete, or return it to <strong>Draft</strong> to request changes.</li>
            </ol>
          </div>
        </div>
      </section>
    </div>
  );
};
