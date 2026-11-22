import { CommonModule } from '@angular/common';
import { Component, Input, inject } from '@angular/core';
import { Router } from '@angular/router';
import { RelationshipGraph, RelationshipNode, searchHitRoute } from '../../core/search/search.models';

interface PositionedNode extends RelationshipNode { x: number; y: number; }
interface PositionedEdge { x1: number; y1: number; x2: number; y2: number; label: string; description: string; }

@Component({
  selector: 'app-relationship-graph',
  standalone: true,
  imports: [CommonModule],
  template: `
    <section class="graph" aria-labelledby="graph-title">
      <h2 id="graph-title">Relationship graph</h2>
      <p>Matched records and their accessible related items. Select a node to open it.</p>
      <p *ngIf="graph.truncated" class="notice" role="status">Graph limited to 100 items or the first 100 matches. Narrow your search to see more.</p>
      <p *ngIf="!graph.nodes.length">No relationships to display.</p>
      <div *ngIf="graph.nodes.length" class="graph-scroll">
        <svg [attr.viewBox]="'0 0 920 ' + height" [style.height.px]="height"
          role="img" aria-label="Relationships between search results">
          <g class="edges" aria-hidden="true">
            <line *ngFor="let edge of edges" [attr.x1]="edge.x1" [attr.y1]="edge.y1" [attr.x2]="edge.x2" [attr.y2]="edge.y2"></line>
          </g>
          <g *ngFor="let node of nodes" class="node" [class.match]="node.matched"
            [attr.transform]="'translate(' + node.x + ',' + node.y + ')'"
            tabindex="0" role="button" [attr.aria-label]="node.kind + ': ' + node.label"
            (click)="open(node)" (keydown.enter)="open(node)" (keydown.space)="open(node); $event.preventDefault()">
            <title>{{ node.kind }}: {{ node.label }}</title>
            <rect width="210" height="58"></rect>
            <text x="10" y="19" class="kind">{{ node.kind === 'externalParty' ? 'External party' : node.kind }}</text>
            <text x="10" y="41">{{ node.label | slice:0:26 }}{{ node.label.length > 26 ? '…' : '' }}</text>
          </g>
        </svg>
      </div>
      <details *ngIf="edges.length">
        <summary>View relationships as a list ({{ edges.length }})</summary>
        <ul><li *ngFor="let edge of edges">{{ edge.description }}</li></ul>
      </details>
      <p *ngIf="graph.nodes.length" class="legend"><span></span> Search match &nbsp; <span class="related"></span> Related item</p>
    </section>
  `,
  styles: [`
    .graph { margin-top:32px; padding:22px; background:var(--app-surface,#fff); border:1px solid var(--app-border,#d9e0db); box-shadow:0 5px 16px rgba(26,52,35,.07); }
    h2 { margin:0 0 8px; font-size:18px; } p { color:var(--app-text-muted,#66736a); font-size:13px; }
    .notice { padding:10px; background:#fff6dc; color:#684e08; }
    .graph-scroll { width:100%; overflow:auto; border:1px solid var(--app-border,#d9e0db); background:var(--app-background,#f7f9f7); }
    svg { display:block; min-width:920px; width:100%; }
    line { stroke:#9aafa0; stroke-width:1.5; }
    .node { cursor:pointer; outline:none; }
    .node rect { fill:#fff; stroke:#a9bbb0; stroke-width:1.5; }
    .node.match rect { fill:#e6f4ea; stroke:#2c7a4d; stroke-width:2; }
    .node:hover rect,.node:focus rect { stroke:#125c32; stroke-width:3; }
    .node text { fill:#26352b; font-size:12px; }
    .node .kind { fill:#2c7a4d; font-size:10px; font-weight:700; text-transform:uppercase; }
    details { margin-top:14px; font-size:13px; } summary { cursor:pointer; font-weight:600; }
    .legend span { display:inline-block; width:10px; height:10px; background:#e6f4ea; border:1px solid #2c7a4d; }
    .legend .related { background:white; border-color:#a9bbb0; }
  `]
})
export class RelationshipGraphComponent {
  private readonly router = inject(Router);
  graph: RelationshipGraph = { nodes: [], edges: [], truncated: false };
  nodes: PositionedNode[] = [];
  edges: PositionedEdge[] = [];
  height = 100;

  @Input({ required: true }) set data(value: RelationshipGraph) {
    this.graph = value;
    this.nodes = value.nodes.map((node, index) => ({
      ...node, x: 15 + (index % 4) * 230, y: 15 + Math.floor(index / 4) * 90
    }));
    this.height = Math.max(100, Math.ceil(this.nodes.length / 4) * 90);
    const positions = new Map(this.nodes.map((node) => [node.key, node]));
    this.edges = value.edges.flatMap((edge) => {
      const source = positions.get(edge.source);
      const target = positions.get(edge.target);
      if (!source || !target) return [];
      return [{ x1: source.x + 105, y1: source.y + 29, x2: target.x + 105, y2: target.y + 29,
        label: edge.label, description: `${source.label} — ${edge.label} — ${target.label}` }];
    });
  }

  open(node: RelationshipNode): void {
    if (node.kind === 'asset' || node.kind === 'externalParty') {
      if (node.parentId) void this.router.navigate(['/disclosures', node.parentId]);
      return;
    }
    void this.router.navigate(searchHitRoute({
      kind: node.kind, id: node.id, label: node.label, parentId: node.parentId, sublabel: null, meta: null
    }));
  }
}
