from langgraph.graph.state import CompiledStateGraph

from app.orchestrator.langgraph_workflow import build_shipsure_graph
from app.orchestrator.bundle import default_agents


def test_graph_compiles():
    graph = build_shipsure_graph(default_agents())
    assert isinstance(graph, CompiledStateGraph)


def test_graph_has_parallel_specialist_nodes():
    graph = build_shipsure_graph(default_agents()).get_graph()
    node_names = set(graph.nodes.keys())
    assert {"architecture", "engineering", "dependencies"}.issubset(node_names)