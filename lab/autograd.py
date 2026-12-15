"""Optional PyTorch autograd path. Only the 96 adjustable edges need gradients."""
import torch


class TorchCircuit:
    def __init__(self, circuit, device):
        if device == "cuda" and not torch.cuda.is_available():
            raise RuntimeError("No CUDA device available. Try --backend cpu or scipy.")
        self.device = device

        def tensor(array, dtype=torch.float64):
            return torch.tensor(array, dtype=dtype, device=device)

        self.src = tensor(circuit.source, torch.long)
        self.dst = tensor(circuit.target, torch.long)
        self.idx = tensor(circuit.idx, torch.long)
        self.inputs = tensor(circuit.inputs)
        self.readout = tensor(circuit.readout)
        self.base = tensor(circuit.base)

    def step(self, pair, delta):
        change = torch.tensor(delta, device=self.device, requires_grad=True)
        weights = self.base.index_add(0, self.idx, change)
        state = torch.zeros_like(self.readout)
        for t in range(1, 10):
            pulses = state.index_select(0, self.src) * weights
            drive = torch.zeros_like(state).index_add_(0, self.dst, pulses)
            state = .45 * state + .55 * torch.tanh(
                1.6 * drive + (self.inputs[pair] if t <= 8 else 0.)
            )
        value = state @ self.readout
        grad, = torch.autograd.grad(value, change)
        return value.item(), grad.detach().cpu().numpy()
