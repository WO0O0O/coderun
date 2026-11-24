# Decision model (written spec for the solver and the second solver)

Units: lift-equivalent percent (u). A 1 percent relative lift of the primary metric is 1 u. Dollars on screen = u x valuePerPct.

## 1. Displayed numbers
- Arms A (control) and B (variant): n visitors, conv conversions. Rates rA = convA/nA, rB = convB/nB.
- Lift L = 100 (rB - rA) / rA percent. Standard error S = 100 sqrt(rA(1-rA)/nA + rB(1-rB)/nB) / rA.
- Pooled test: p = two-sided normal p of (rB - rA) / sqrt(pool(1-pool)(1/nA + 1/nB)).
- Split check: chi2 = (nA - nB)^2 / (nA + nB), one degree of freedom, p_split = P(chi2_1 > chi2).

## 2. Prior and posterior
Effect e (percent) has prior: e = 0 with probability 1 - w, else e ~ Normal(0, tau^2). w = displayed winRate, tau = 4.
An estimate x with standard error s has likelihood Normal(e, s^2). Posterior mean of e:
 P = w N(x; 0, s^2 + tau^2) / (w N(x; 0, s^2 + tau^2) + (1 - w) N(x; 0, s^2)),
 mean = P * m, m = (x / s^2) / (1/tau^2 + 1/s^2).

## 3. Which evidence is used
- If p_split < 0.001 the data are untrusted: the current estimate is dropped (prior only).
- Else if p < 0.05 and L > 0 and last7.lift < L / 3, the estimate is the last-7-day one: x = last7.lift, s = last7.se, window = min(7, daysRun) days.
- Otherwise x = L, s = S, window = daysRun days.
- Extra data from extending: extra variance V = s^2 x window / extendDays (more days of the same traffic). Delay weeks = extendDays / 7.
- Rollout cost c = rolloutCost / valuePerPct. Extension fixed cost f = extendCost / valuePerPct.

## 4. Expected values
- KILL = 0.
- SHIP = posterior mean (section 2, from the current estimate; prior only if untrusted) minus c.
- WAIT: a new estimate y of the extra data alone will arrive, y ~ the predictive of the extra data given the current posterior (spike: Normal(0, V); slab: Normal(m_cur, va_cur + V)), mixed by the current P. Combine current and extra by precision weighting (prior only if untrusted; then the extra data alone), take the posterior mean, then max(that - c, 0). WAIT = E[that] x (1 - weeks/26) - f.

## 5. Points
Best EV scores 70. Any other call scores round(35 x ((EV - worstEV)/(bestEV - worstEV))^2).
