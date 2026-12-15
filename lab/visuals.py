"""Plotly figures built from a checkpoint and a real forward pass."""
import numpy as np
import plotly.graph_objects as go

MINT, CORAL, GRAY = "#57e4c4", "#ff946c", "#8ca5bf"
CLEAR = "rgba(0,0,0,0)"


def network(c, states, step):
    x, y, z = c.positions.T
    coords = []
    for axis in (x, y, z):
        coords.append(np.column_stack((axis[c.src], axis[c.dst],
                                        np.full(len(c.idx), np.nan))).ravel())
    lines = go.Scatter3d(x=coords[0], y=coords[1], z=coords[2], mode="lines",
                         line=dict(width=2, color="#536b83"), opacity=.52, hoverinfo="skip")

    def markers(i):
        return dict(color=states[i], size=2.1 + 4.8*abs(states[i]),
                    colorscale=[[0, CORAL], [.5, "#41536d"], [1, MINT]],
                    cmin=-1, cmax=1, opacity=.93)

    points = go.Scatter3d(x=x, y=y, z=z, mode="markers", marker=markers(step),
                          hovertemplate="Cell %{pointNumber}<br>Activity %{marker.color:.4f}<extra></extra>")
    fig = go.Figure(data=[lines, points])
    fig.update_layout(
        height=430, margin=dict(l=0, r=0, t=0, b=4), showlegend=False,
        paper_bgcolor=CLEAR, font=dict(color=GRAY), uirevision="fly",
        scene=dict(bgcolor=CLEAR, aspectmode="data",
                   camera=dict(eye=dict(x=.2, y=-1.32, z=.7)),
                   **{a+"axis": dict(visible=False) for a in "xyz"}),
        annotations=[dict(x=.02, y=.96, xref="paper", yref="paper", showarrow=False,
                          text=f"STEP {step:02} / 12")])
    return fig


def curve(history, field, color):
    fig = go.Figure(go.Scatter(
        x=[r["trial"] for r in history], y=[r[field] for r in history],
        mode="lines+markers", line=dict(color=color, width=2.5), marker=dict(size=5),
        fill="tozeroy", fillcolor="rgba(96,176,191,.08)",
        hovertemplate="Trial %{x} · %{y:.4g}<extra></extra>"))
    fig.update_layout(height=170, paper_bgcolor=CLEAR, plot_bgcolor=CLEAR,
                      margin=dict(l=4, t=8, b=8, r=8), font=dict(color=GRAY),
                      xaxis=dict(title="Training trial", showgrid=False),
                      yaxis=dict(gridcolor="#233143", rangemode="tozero",
                                 range=[0, 20.5] if field == "hits" else None))
    return fig
