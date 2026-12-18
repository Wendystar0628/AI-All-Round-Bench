import Mathlib.Data.ZMod.Basic
import Mathlib.Data.Set.Card
import Mathlib.Algebra.Polynomial.Derivative
import Mathlib.Algebra.Polynomial.Roots
import Mathlib.Algebra.Polynomial.BigOperators
import Mathlib.FieldTheory.Finite.Basic
import Mathlib.Tactic

open Polynomial

private lemma prod_X_add_C_coeff_natDegree_le {α R : Type*} [CommRing R] [DecidableEq α]
    (s : Finset α) (g : α → R[X]) (hg : ∀ a ∈ s, (g a).natDegree ≤ 1) :
    ∀ k, ((∏ a ∈ s, (X + C (g a))).coeff k).natDegree ≤ s.card - k := by
  induction s using Finset.induction with
  | empty =>
    intro k
    simp only [Finset.prod_empty, coeff_one]
    split_ifs <;> simp
  | @insert a s ha ih =>
    intro k
    rw [Finset.prod_insert ha, Finset.card_insert_of_notMem ha]
    have hga : (g a).natDegree ≤ 1 := hg a (Finset.mem_insert_self a s)
    have hih := ih (fun b hb => hg b (Finset.mem_insert_of_mem hb))
    rw [add_mul, mul_comm (C (g a))]
    rw [coeff_add]
    cases k with
    | zero =>
      simp only [coeff_X_mul_zero, Nat.sub_zero, zero_add, coeff_mul_C]
      refine (natDegree_mul_le).trans ?_
      have := hih 0
      simp only [Nat.sub_zero] at this
      omega
    | succ k =>
      simp only [coeff_X_mul, coeff_mul_C, Nat.add_sub_add_right]
      refine (natDegree_add_le _ _).trans (max_le (hih k) ?_)
      by_cases hk : s.card ≤ k
      · have hzero : (∏ b ∈ s, (X + C (g b))).coeff (k + 1) = 0 := by
          apply coeff_eq_zero_of_natDegree_lt
          have hdeg : (∏ b ∈ s, (X + C (g b))).natDegree ≤ s.card := by
            by_cases hnt : Nontrivial R
            · refine (natDegree_prod_le s _).trans ?_
              have : ∑ b ∈ s, (X + C (g b)).natDegree ≤ ∑ _b ∈ s, 1 := by
                refine Finset.sum_le_sum fun b _ => ?_
                rw [natDegree_X_add_C]
              simp
            · rw [not_nontrivial_iff_subsingleton] at hnt
              have : (∏ b ∈ s, (X + C (g b))) = 0 := Subsingleton.elim _ _
              rw [this, natDegree_zero]; exact Nat.zero_le _
          omega
        simp [hzero]
      · push Not at hk
        refine (natDegree_mul_le).trans ?_
        have := hih (k + 1)
        omega

private lemma prod_X_sub_C_zmod (p : ℕ) [Fact p.Prime] :
    (∏ c : ZMod p, (X - C c : (ZMod p)[X])) = X ^ p - X := by
  have hp : 0 < p := (Fact.out : p.Prime).pos
  have h1 : (X ^ p - X : (ZMod p)[X]).Monic := by
    apply monic_X_pow_sub
    have : 1 < p := (Fact.out : p.Prime).one_lt
    simpa [natDegree_X] using this
  have h2 : (∏ c : ZMod p, (X - C c : (ZMod p)[X])).Monic :=
    monic_prod_of_monic _ _ fun c _ => monic_X_sub_C c
  have hroots : ∀ c : ZMod p, (X - C c : (ZMod p)[X]) ∣ (X ^ p - X) := by
    intro c
    rw [dvd_iff_isRoot, IsRoot, eval_sub, eval_pow, eval_X, ZMod.pow_card, sub_self]
  have hdvd : (∏ c : ZMod p, (X - C c : (ZMod p)[X])) ∣ (X ^ p - X) := by
    refine Fintype.prod_dvd_of_coprime ?_ hroots
    intro a b hab
    exact isCoprime_X_sub_C_of_isUnit_sub (isUnit_iff_ne_zero.mpr (sub_ne_zero.mpr hab))
  obtain ⟨Q, hQ⟩ := hdvd
  have hdeg1 : (X ^ p - X : (ZMod p)[X]).natDegree = p := by
    rw [natDegree_sub_eq_left_of_natDegree_lt]
    · simp
    · simpa [natDegree_X] using (Fact.out : p.Prime).one_lt
  have hdeg2 : (∏ c : ZMod p, (X - C c : (ZMod p)[X])).natDegree = p := by
    rw [natDegree_prod_of_monic _ _ fun c _ => monic_X_sub_C c]
    simp [ZMod.card]
  have hQne : Q ≠ 0 := by
    rintro rfl; simp at hQ; exact h1.ne_zero hQ
  have hQdeg : Q.natDegree = 0 := by
    have := congr_arg natDegree hQ
    rw [hdeg1, natDegree_mul h2.ne_zero hQne, hdeg2] at this
    omega
  have hQeq : Q = C (Q.leadingCoeff) := by
    rw [leadingCoeff, hQdeg]; exact eq_C_of_natDegree_eq_zero hQdeg
  have hlc : Q.leadingCoeff = 1 := by
    have := congr_arg leadingCoeff hQ
    rw [h1.leadingCoeff, leadingCoeff_mul, h2.leadingCoeff, one_mul] at this
    exact this.symm
  rw [hQ, hQeq, hlc, C_1, mul_one]

private lemma classify_half_poly (p : ℕ) [Fact p.Prime] (hp : 5 ≤ p)
    (G : (ZMod p)[X]) (μ : ZMod p)
    (hd : 2 * G.natDegree = p + 1) (hG : G.Monic)
    (heq : 2 * G * (derivative G - C μ) = X ^ p - X) :
    ∃ u s : ZMod p, (s = 1 ∨ s = -1) ∧
      G = (X - C u) ^ G.natDegree + C s * (X - C u) ∧
      μ = (3 / 2 : ZMod p) * s := by
  set d := G.natDegree
  have hd_ge : 3 ≤ d := by omega
  have hchar : CharP (ZMod p) p := ZMod.charP p
  have h2ne : (2 : ZMod p) ≠ 0 := by
    intro h
    have : p ∣ 2 := (ZMod.natCast_eq_zero_iff 2 p).mp (by simpa using h)
    have := Nat.le_of_dvd (by norm_num) this
    omega
  have h2d : (2 : ZMod p) * (d : ZMod p) = 1 := by
    have : ((2 * d : ℕ) : ZMod p) = ((p + 1 : ℕ) : ZMod p) := by rw [hd]
    push_cast at this
    simpa [ZMod.natCast_self] using this
  have hd_ne : (d : ZMod p) ≠ 0 := by
    intro h; rw [h, mul_zero] at h2d; exact zero_ne_one h2d
  -- Shift G to eliminate coefficient of X^(d - 1)
  set u : ZMod p := -(2 : ZMod p) * G.coeff (d - 1)
  set G₁ : (ZMod p)[X] := G.comp (X + C u)
  have hG1_monic : G₁.Monic := hG.comp (monic_X_add_C u) (by rw [natDegree_X_add_C]; norm_num)
  have hG1_deg : G₁.natDegree = d := by
    rw [natDegree_comp, natDegree_X_add_C, mul_one]
  have hG1_coeff : G₁.coeff (d - 1) = 0 := by
    have hsum : G = X ^ d + C (G.coeff (d - 1)) * X ^ (d - 1) +
        (G - X ^ d - C (G.coeff (d - 1)) * X ^ (d - 1)) := by ring
    set R : (ZMod p)[X] := G - X ^ d - C (G.coeff (d - 1)) * X ^ (d - 1)
    have hRdeg : ∀ j ≥ d - 1, R.coeff j = 0 := by
      intro j hj
      by_cases h1 : j = d
      · subst h1
        have hne : d ≠ d - 1 := by omega
        have hcd : G.coeff d = 1 := hG.coeff_natDegree
        simp [R, coeff_X_pow, hcd, hne]
      · by_cases h2 : j = d - 1
        · subst h2
          have : d - 1 ≠ d := by omega
          simp [R, coeff_X_pow, this]
        · have hgt : d < j := by omega
          have hG0 : G.coeff j = 0 := coeff_eq_zero_of_natDegree_lt hgt
          simp [R, coeff_X_pow, hG0, show j ≠ d by omega, show j ≠ d - 1 by omega]
    have hRcomp : (R.comp (X + C u)).coeff (d - 1) = 0 := by
      by_cases hR0 : R = 0
      · simp [hR0]
      · apply coeff_eq_zero_of_natDegree_lt
        rw [natDegree_comp, natDegree_X_add_C, mul_one]
        have : R.natDegree < d - 1 := by
          by_contra hge
          push Not at hge
          exact leadingCoeff_ne_zero.mpr hR0 (hRdeg R.natDegree hge)
        exact this
    have hG1_eq : G₁ = (X + C u) ^ d + C (G.coeff (d - 1)) * (X + C u) ^ (d - 1) +
        R.comp (X + C u) := by
      dsimp [G₁]
      conv_lhs => rw [hsum]
      simp [add_comp, mul_comp, pow_comp]
    rw [hG1_eq, coeff_add, coeff_add, hRcomp, add_zero]
    rw [coeff_C_mul]
    rw [add_pow, add_pow]
    simp only [finsetSum_coeff]
    have hsum1 : ∑ m ∈ Finset.range (d + 1), (X ^ m * C u ^ (d - m) * (d.choose m : (ZMod p)[X])).coeff (d - 1) =
        (d : ZMod p) * u := by
      rw [Finset.sum_eq_single (d - 1)]
      · have h1 : d - (d - 1) = 1 := by omega
        rw [h1, pow_one, ← C_eq_natCast, mul_assoc, ← C_mul, mul_comm (X ^ (d - 1)), coeff_C_mul,
          coeff_X_pow_self, mul_one, mul_comm, ← Nat.choose_symm (by omega : d - 1 ≤ d), h1,
          Nat.choose_one_right]
      · intro m _ hne
        rw [← C_eq_natCast, mul_assoc, mul_comm (X ^ m), ← C_pow, ← C_mul, coeff_C_mul, coeff_X_pow,
          ite_eq_right hne.symm, mul_zero]
      · intro h; simp at h
    have hsum2 : ∑ m ∈ Finset.range (d - 1 + 1),
        (X ^ m * C u ^ (d - 1 - m) * ((d - 1).choose m : (ZMod p)[X])).coeff (d - 1) = 1 := by
      rw [Finset.sum_eq_single (d - 1)]
      · simp
      · intro m _ hne
        rw [← C_eq_natCast, mul_assoc, mul_comm (X ^ m), ← C_pow, ← C_mul, coeff_C_mul, coeff_X_pow,
          ite_eq_right hne.symm, mul_zero]
      · intro h; simp at h
    rw [hsum1, hsum2, mul_one]
    dsimp [u]
    calc (d : ZMod p) * (-(2 : ZMod p) * G.coeff (d - 1)) + G.coeff (d - 1)
        = -(2 * (d : ZMod p)) * G.coeff (d - 1) + G.coeff (d - 1) := by ring
      _ = -1 * G.coeff (d - 1) + G.coeff (d - 1) := by rw [h2d]
      _ = 0 := by ring
  -- Transform functional equation to G₁
  have heq1 : 2 * G₁ * (derivative G₁ - C μ) = X ^ p - X := by
    have h := congr_arg (fun q : (ZMod p)[X] => q.comp (X + C u)) heq
    have hder : derivative G₁ = (derivative G).comp (X + C u) := by
      dsimp [G₁]
      rw [derivative_comp, derivative_add, derivative_X, derivative_C, add_zero, one_mul]
    have hrhs : (X ^ p - X : (ZMod p)[X]).comp (X + C u) = X ^ p - X := by
      rw [sub_comp, pow_comp, X_comp, add_pow_char, ← C_pow, ZMod.pow_card]
      ring
    rw [mul_comp, mul_comp, sub_comp, C_comp, ofNat_comp, ← hder, hrhs] at h
    exact h
  -- Write G₁ = X^d + g
  set g : (ZMod p)[X] := G₁ - X ^ d
  have hG1_sub : G₁ = X ^ d + g := by dsimp [g]; ring
  have hg_coeff_hi : ∀ j ≥ d - 1, g.coeff j = 0 := by
    intro j hj
    by_cases h1 : j = d
    · subst h1; simp [g, coeff_X_pow, hG1_deg ▸ hG1_monic.coeff_natDegree]
    · by_cases h2 : j = d - 1
      · subst h2; simp [g, coeff_X_pow, hG1_coeff, show d - 1 ≠ d by omega]
      · have hgt : G₁.natDegree < j := by rw [hG1_deg]; omega
        simp [g, coeff_X_pow, coeff_eq_zero_of_natDegree_lt hgt, show j ≠ d by omega]
  have hg_deg_le : g.natDegree ≤ d - 2 := by
    by_cases hg0 : g = 0
    · simp [hg0]
    · by_contra hgt
      push Not at hgt
      exact leadingCoeff_ne_zero.mpr hg0 (hg_coeff_hi g.natDegree (by omega))
  -- Expand heq1
  have hexp : 2 * X ^ d * (derivative g - C μ) + X ^ (d - 1) * g +
      2 * g * (derivative g - C μ) = -X := by
    have hdp : (d : ℕ) + (d - 1) = p := by omega
    have hder_g : derivative G₁ = C (d : ZMod p) * X ^ (d - 1) + derivative g := by
      rw [hG1_sub, derivative_add, derivative_X_pow]
    have h1 : 2 * (X ^ d + g) * (C (d : ZMod p) * X ^ (d - 1) + derivative g - C μ) = X ^ p - X := by
      rw [← hG1_sub, ← hder_g]; exact heq1
    have h2 : (2 : (ZMod p)[X]) * C (d : ZMod p) = 1 := by
      rw [← C_ofNat, ← C_mul, h2d, C_1]
    have h3 : 2 * X ^ d * (C (d : ZMod p) * X ^ (d - 1)) = X ^ p := by
      calc 2 * X ^ d * (C (d : ZMod p) * X ^ (d - 1))
          = (2 * C (d : ZMod p)) * (X ^ d * X ^ (d - 1)) := by ring
        _ = 1 * X ^ (d + (d - 1)) := by rw [h2, ← pow_add]
        _ = X ^ p := by rw [one_mul, hdp]
    have h4 : 2 * g * (C (d : ZMod p) * X ^ (d - 1)) = X ^ (d - 1) * g := by
      calc 2 * g * (C (d : ZMod p) * X ^ (d - 1))
          = (2 * C (d : ZMod p)) * (X ^ (d - 1) * g) := by ring
        _ = X ^ (d - 1) * g := by rw [h2, one_mul]
    have h5 : 2 * (X ^ d + g) * (C (d : ZMod p) * X ^ (d - 1) + derivative g - C μ) =
        X ^ p + 2 * X ^ d * (derivative g - C μ) + X ^ (d - 1) * g +
        2 * g * (derivative g - C μ) := by
      calc 2 * (X ^ d + g) * (C (d : ZMod p) * X ^ (d - 1) + derivative g - C μ)
          = 2 * X ^ d * (C (d : ZMod p) * X ^ (d - 1)) +
            2 * X ^ d * (derivative g - C μ) +
            2 * g * (C (d : ZMod p) * X ^ (d - 1)) +
            2 * g * (derivative g - C μ) := by ring
        _ = X ^ p + 2 * X ^ d * (derivative g - C μ) + X ^ (d - 1) * g +
            2 * g * (derivative g - C μ) := by rw [h3, h4]
    rw [h5] at h1
    linear_combination h1
  -- Show g.natDegree ≤ 1
  have hg_le1 : g.natDegree ≤ 1 := by
    by_contra hgt
    push Not at hgt
    set k := g.natDegree
    have hk_ne : g.coeff k ≠ 0 := leadingCoeff_ne_zero.mpr (by
      intro hz; simp [k, hz] at hgt)
    have hcoef := congr_arg (fun q : (ZMod p)[X] => q.coeff (d + k - 1)) hexp
    have hrhs0 : (-X : (ZMod p)[X]).coeff (d + k - 1) = 0 := by
      rw [coeff_neg, coeff_X_of_ne_one (by omega), neg_zero]
    have ht1 : (2 * X ^ d * (derivative g - C μ)).coeff (d + k - 1) =
        2 * (k : ZMod p) * g.coeff k := by
      rw [show (2 : (ZMod p)[X]) * X ^ d * (derivative g - C μ) =
        X ^ d * (2 * (derivative g - C μ)) by ring]
      rw [show d + k - 1 = (k - 1) + d by omega, coeff_X_pow_mul]
      rw [show (2 : (ZMod p)[X]) = C 2 by exact (C_ofNat 2).symm, coeff_C_mul, coeff_sub,
        coeff_C, ite_eq_right (by omega), sub_zero, coeff_derivative]
      rw [show (k - 1 : ℕ) + 1 = k by omega]
      have hkcast : ((k - 1 : ℕ) : ZMod p) + 1 = (k : ZMod p) := by
        rw [Nat.cast_sub (by omega : 1 ≤ k), Nat.cast_one, sub_add_cancel]
      rw [hkcast]; ring
    have ht2 : (X ^ (d - 1) * g).coeff (d + k - 1) = g.coeff k := by
      rw [show d + k - 1 = k + (d - 1) by omega, coeff_X_pow_mul]
    have ht3 : (2 * g * (derivative g - C μ)).coeff (d + k - 1) = 0 := by
      apply coeff_eq_zero_of_natDegree_lt
      have hdg : (derivative g - C μ).natDegree ≤ k - 1 := by
        refine (natDegree_sub_le _ _).trans (max_le (natDegree_derivative_le g) ?_)
        rw [natDegree_C]; exact Nat.zero_le _
      calc (2 * g * (derivative g - C μ)).natDegree
          ≤ (2 * g).natDegree + (derivative g - C μ).natDegree := natDegree_mul_le
        _ ≤ g.natDegree + (k - 1) := by
            have : (2 * g).natDegree ≤ g.natDegree := by
              rw [show (2 : (ZMod p)[X]) = C 2 by exact (C_ofNat 2).symm]
              exact natDegree_C_mul_le 2 g
            omega
        _ = k + (k - 1) := rfl
        _ < d + k - 1 := by omega
    rw [coeff_add, coeff_add, ht1, ht2, ht3, add_zero, hrhs0] at hcoef
    have hfac : ((2 * k + 1 : ℕ) : ZMod p) * g.coeff k = 0 := by
      push_cast; linear_combination hcoef
    have hzero : ((2 * k + 1 : ℕ) : ZMod p) = 0 := (mul_eq_zero.mp hfac).resolve_right hk_ne
    have hdvd : p ∣ 2 * k + 1 := (ZMod.natCast_eq_zero_iff (2 * k + 1) p).mp hzero
    have hle := Nat.le_of_dvd (by omega) hdvd
    omega
  -- Write g = C a1 * X + C a0
  set a1 : ZMod p := g.coeff 1
  set a0 : ZMod p := g.coeff 0
  have hg_lin : g = C a1 * X + C a0 := by
    ext j
    cases j with
    | zero => simp [a0]
    | succ j =>
      cases j with
      | zero => simp [a1]
      | succ j =>
        have : g.coeff (j + 2) = 0 := coeff_eq_zero_of_natDegree_lt (by omega)
        simp [this]
  have hder_lin : derivative g = C a1 := by
    rw [hg_lin, derivative_add, derivative_C_mul, derivative_X, derivative_C, mul_one, add_zero]
  rw [hder_lin, hg_lin] at hexp
  have hexp' : C (3 * a1 - 2 * μ) * X ^ d + C a0 * X ^ (d - 1) +
      C (2 * a1 * (a1 - μ) + 1) * X + C (2 * a0 * (a1 - μ)) = 0 := by
    have hC2 : (2 : (ZMod p)[X]) = C 2 := (C_ofNat 2).symm
    rw [hC2] at hexp
    have hrewrite :
        C 2 * X ^ d * (C a1 - C μ) + X ^ (d - 1) * (C a1 * X + C a0) +
        C 2 * (C a1 * X + C a0) * (C a1 - C μ) + X =
        C (3 * a1 - 2 * μ) * X ^ d + C a0 * X ^ (d - 1) +
        C (2 * a1 * (a1 - μ) + 1) * X + C (2 * a0 * (a1 - μ)) := by
      have hpow : X ^ (d - 1) * X = (X : (ZMod p)[X]) ^ d := by
        rw [← pow_succ, show d - 1 + 1 = d by omega]
      calc C 2 * X ^ d * (C a1 - C μ) + X ^ (d - 1) * (C a1 * X + C a0) +
            C 2 * (C a1 * X + C a0) * (C a1 - C μ) + X
          = C 2 * (C a1 - C μ) * X ^ d + C a1 * (X ^ (d - 1) * X) + C a0 * X ^ (d - 1) +
            C 2 * C a1 * (C a1 - C μ) * X + X + C 2 * C a0 * (C a1 - C μ) := by ring
        _ = (C 2 * (C a1 - C μ) + C a1) * X ^ d + C a0 * X ^ (d - 1) +
            (C 2 * C a1 * (C a1 - C μ) + 1) * X + C 2 * C a0 * (C a1 - C μ) := by rw [hpow]; ring
        _ = C (3 * a1 - 2 * μ) * X ^ d + C a0 * X ^ (d - 1) +
            C (2 * a1 * (a1 - μ) + 1) * X + C (2 * a0 * (a1 - μ)) := by
            simp only [← C_mul, ← C_sub, ← C_add, ← C_1]
            congr 2; ring_nf
    linear_combination -hrewrite + hexp
  have hc_d : 3 * a1 - 2 * μ = 0 := by
    have := congr_arg (fun q : (ZMod p)[X] => q.coeff d) hexp'
    rw [coeff_add, coeff_add, coeff_add, coeff_C_mul, coeff_C_mul, coeff_C_mul,
      coeff_X_pow, coeff_X_pow, coeff_X, coeff_C] at this
    simpa [show d ≠ d - 1 by omega, show (1 : ℕ) ≠ d by omega, show d ≠ 0 by omega] using this
  have hc_d1 : a0 = 0 := by
    have := congr_arg (fun q : (ZMod p)[X] => q.coeff (d - 1)) hexp'
    rw [coeff_add, coeff_add, coeff_add, coeff_C_mul, coeff_C_mul, coeff_C_mul,
      coeff_X_pow, coeff_X_pow, coeff_X, coeff_C] at this
    simpa [show d - 1 ≠ d by omega, show (1 : ℕ) ≠ d - 1 by omega, show d - 1 ≠ 0 by omega] using this
  have hc_1 : 2 * a1 * (a1 - μ) + 1 = 0 := by
    have := congr_arg (fun q : (ZMod p)[X] => q.coeff 1) hexp'
    rw [coeff_add, coeff_add, coeff_add, coeff_C_mul, coeff_C_mul, coeff_C_mul,
      coeff_X_pow, coeff_X_pow, coeff_X, coeff_C] at this
    simpa [show 1 ≠ d by omega, show 1 ≠ d - 1 by omega] using this
  have hμ : μ = (3 / 2 : ZMod p) * a1 := by
    have h1 : 2 * μ = 3 * a1 := by linear_combination -hc_d
    calc μ = (2 : ZMod p)⁻¹ * (2 * μ) := by field_simp [h2ne]
      _ = (2 : ZMod p)⁻¹ * (3 * a1) := by rw [h1]
      _ = (3 / 2 : ZMod p) * a1 := by ring
  have ha1_sq : a1 ^ 2 = 1 := by
    rw [hμ] at hc_1
    have : -a1 ^ 2 + 1 = 0 := by field_simp [h2ne] at hc_1; linear_combination hc_1
    linear_combination -this
  have ha1_pm : a1 = 1 ∨ a1 = -1 := sq_eq_one_iff.mp ha1_sq
  have hG_rec : G = (X - C u) ^ d + C a1 * (X - C u) := by
    have hG1_eq : G₁ = X ^ d + C a1 * X := by
      rw [hG1_sub, hg_lin, hc_d1, C_0, add_zero]
    have hcomp := congr_arg (fun q : (ZMod p)[X] => q.comp (X - C u)) hG1_eq
    have hlhs : G₁.comp (X - C u) = G := by
      dsimp [G₁]; rw [comp_assoc]; simp
    rw [hlhs] at hcomp
    simpa [add_comp, mul_comp, pow_comp] using hcomp
  exact ⟨u, a1, ha1_pm, hG_rec, hμ⟩

private lemma rootMult_finset_prod {ι R : Type*} [CommRing R] [IsDomain R] [DecidableEq R]
    (t : Finset ι) (q : ι → R[X]) (r : R) (hne : ∀ a ∈ t, q a ≠ 0) :
    (∏ a ∈ t, q a).rootMultiplicity r = ∑ a ∈ t, (q a).rootMultiplicity r := by
  classical
  induction t using Finset.induction with
  | empty => simp [rootMultiplicity_eq_zero]
  | @insert a t ha ih =>
    rw [Finset.prod_insert ha, Finset.sum_insert ha, rootMultiplicity_mul]
    · rw [ih fun b hb => hne b (Finset.mem_insert_of_mem hb)]
    · exact mul_ne_zero (hne a (Finset.mem_insert_self a t))
        (Finset.prod_ne_zero_iff.mpr fun b hb => hne b (Finset.mem_insert_of_mem hb))

theorem problem2 (p : ℕ) [Fact p.Prime] (hp : 2 < p)
    (f : ZMod p → ZMod p)
    (hf : ¬ ∃ a b : ZMod p, ∀ x, f x = a * x + b) :
    p + 3 ≤ 2 * Set.ncard {m : ZMod p |
      ∃ x y : ZMod p, x ≠ y ∧ f x - f y = m * (x - y)} := by
  classical
  have hprime : p.Prime := Fact.out
  set D : Finset (ZMod p) := Finset.univ.filter fun m =>
    ∃ x y : ZMod p, x ≠ y ∧ f x - f y = m * (x - y)
  have hD_card : Set.ncard {m : ZMod p |
      ∃ x y : ZMod p, x ≠ y ∧ f x - f y = m * (x - y)} = D.card := by
    have : {m : ZMod p | ∃ x y : ZMod p, x ≠ y ∧ f x - f y = m * (x - y)} = (D : Set (ZMod p)) := by
      ext m; simp [D]
    rw [this, Set.ncard_coe_finset]
  rw [hD_card]
  -- Handle p = 3 directly
  by_cases hp3 : p = 3
  · subst hp3
    have hcard_eq : D.card = 3 := by
      by_contra hne
      have hlt : D.card < 3 := lt_of_le_of_ne (by simpa [ZMod.card] using Finset.card_le_univ D) hne
      have hslope : ∀ x y : ZMod 3, x ≠ y → (f x - f y) / (x - y) ∈ D := by
        intro x y hxy
        simp only [D, Finset.mem_filter, Finset.mem_univ, true_and]
        exact ⟨x, y, hxy, by field_simp [sub_ne_zero.mpr hxy]⟩
      set s01 := (f 0 - f 1) / (0 - 1)
      set s02 := (f 0 - f 2) / (0 - 2)
      set s12 := (f 1 - f 2) / (1 - 2)
      have h01_ne : (0 : ZMod 3) ≠ 1 := fun h => by
        have := congr_arg ZMod.val h; change 0 = 1 at this; norm_num at this
      have h02_ne : (0 : ZMod 3) ≠ 2 := fun h => by
        have := congr_arg ZMod.val h; change 0 = 2 at this; norm_num at this
      have h12_ne : (1 : ZMod 3) ≠ 2 := fun h => by
        have := congr_arg ZMod.val h; change 1 = 2 at this; norm_num at this
      have h01 : s01 ∈ D := hslope 0 1 h01_ne
      have h02 : s02 ∈ D := hslope 0 2 h02_ne
      have h12 : s12 ∈ D := hslope 1 2 h12_ne
      have hnot_all : ¬ (s01 ≠ s02 ∧ s01 ≠ s12 ∧ s02 ≠ s12) := by
        intro ⟨h1, h2, h3⟩
        have hsub : ({s01, s02, s12} : Finset (ZMod 3)) ⊆ D := by
          intro x hx; simp only [Finset.mem_insert, Finset.mem_singleton] at hx
          rcases hx with rfl | rfl | rfl <;> assumption
        have hle := Finset.card_le_card hsub
        rw [Finset.card_insert_of_notMem (by simp [h1, h2]),
            Finset.card_insert_of_notMem (by simp [h3]),
            Finset.card_singleton] at hle
        omega
      have hcol : s01 = s02 := by
        by_contra hne0
        push Not at hnot_all
        have h12_eq := hnot_all hne0
        have hd1 : f 0 - f 1 = s01 * (0 - 1) := by dsimp [s01]; exact (div_mul_cancel₀ _ (sub_ne_zero.mpr h01_ne)).symm
        have hd2 : f 0 - f 2 = s02 * (0 - 2) := by dsimp [s02]; exact (div_mul_cancel₀ _ (sub_ne_zero.mpr h02_ne)).symm
        have hd3 : f 1 - f 2 = s12 * (1 - 2) := by dsimp [s12]; exact (div_mul_cancel₀ _ (sub_ne_zero.mpr h12_ne)).symm
        by_cases h1 : s01 = s12
        · have : s01 = s02 := by
            have := show (f 0 - f 1) + (f 1 - f 2) = f 0 - f 2 by ring
            rw [hd1, hd3, hd2, ← h1] at this
            have h' : s01 * (0 - 2) = s02 * (0 - 2) := by linear_combination this
            exact mul_right_cancel₀ (sub_ne_zero.mpr h02_ne) h'
          exact hne0 this
        · have h2 : s02 = s12 := h12_eq h1
          have : s01 = s02 := by
            have := show (f 0 - f 2) - (f 1 - f 2) = f 0 - f 1 by ring
            rw [hd2, hd3, hd1, ← h2] at this
            have h' : s02 * (0 - 1) = s01 * (0 - 1) := by linear_combination this
            exact (mul_right_cancel₀ (sub_ne_zero.mpr h01_ne) h').symm
          exact hne0 this
      apply hf
      refine ⟨s01, f 0, fun x => ?_⟩
      have hd1 : f 0 - f 1 = s01 * (0 - 1) := by dsimp [s01]; exact (div_mul_cancel₀ _ (sub_ne_zero.mpr h01_ne)).symm
      have hd2 : f 0 - f 2 = s01 * (0 - 2) := by
        rw [hcol]; dsimp [s02]; exact (div_mul_cancel₀ _ (sub_ne_zero.mpr h02_ne)).symm
      fin_cases x
      · change f 0 = s01 * 0 + f 0; ring
      · change f 1 = s01 * 1 + f 0; linear_combination -hd1
      · change f 2 = s01 * 2 + f 0; linear_combination -hd2
    omega
  -- Now p ≥ 5 and p is odd
  have hp5 : 5 ≤ p := by
    have hodd : p % 2 = 1 := hprime.eq_two_or_odd.resolve_left (by omega)
    omega
  have hp_odd : p % 2 = 1 := hprime.eq_two_or_odd.resolve_left (by omega)
  have h2ne : (2 : ZMod p) ≠ 0 := by
    intro h
    have : p ∣ 2 := (ZMod.natCast_eq_zero_iff 2 p).mp (by simpa using h)
    have := Nat.le_of_dvd (by norm_num) this
    omega
  -- Proof by contradiction
  by_contra hlt
  push Not at hlt
  have hD_le : 2 * D.card ≤ p + 1 := by omega
  set N : Finset (ZMod p) := Finset.univ \ D
  have hN_card : N.card + D.card = p := by
    have := Finset.card_sdiff_add_card_eq_card (Finset.subset_univ D)
    simpa [N, ZMod.card] using this
  have hD_ge2 : 2 ≤ D.card := by
    by_contra hsmall
    push Not at hsmall
    apply hf
    have h01 : (0 : ZMod p) ≠ 1 := zero_ne_one
    set a := (f 1 - f 0) / (1 - 0)
    have haD : a ∈ D := by
      simp only [D, Finset.mem_filter, Finset.mem_univ, true_and]
      exact ⟨1, 0, h01.symm, by dsimp [a]; field_simp [sub_ne_zero.mpr h01.symm]⟩
    refine ⟨a, f 0, fun x => ?_⟩
    by_cases hx : x = 0
    · subst hx; simp
    · set m := (f x - f 0) / (x - 0)
      have hmD : m ∈ D := by
        simp only [D, Finset.mem_filter, Finset.mem_univ, true_and]
        exact ⟨x, 0, hx, by dsimp [m]; field_simp [sub_ne_zero.mpr hx]⟩
      have hma : m = a := by
        by_contra hne
        have hle := Finset.card_le_card (Finset.insert_subset_iff.mpr ⟨hmD, Finset.singleton_subset_iff.mpr haD⟩)
        rw [Finset.card_pair hne] at hle
        omega
      have : f x - f 0 = a * (x - 0) := by
        rw [← hma]; dsimp [m]; field_simp [sub_ne_zero.mpr hx]
      linear_combination this
  -- Build Rédei polynomial H(X, Y) ∈ (ZMod p)[Y][X]
  set H : (ZMod p)[X][X] := ∏ a : ZMod p, (X + C (C a * X - C (f a)))
  set gXY : (ZMod p)[X][X] := H - (X ^ p - X)
  have hgXY_deg : ∀ k, (gXY.coeff k).natDegree ≤ p - k := by
    intro k
    have hH := prod_X_add_C_coeff_natDegree_le Finset.univ
      (fun a : ZMod p => C a * X - C (f a))
      (fun a _ => by
        refine (natDegree_sub_le _ _).trans (max_le ?_ (by simp))
        exact (natDegree_C_mul_le a X).trans (by simp)) k
    simp only [Finset.card_univ, ZMod.card] at hH
    have hXp : ((X ^ p - X : (ZMod p)[X][X]).coeff k).natDegree ≤ 0 := by
      rw [coeff_sub, coeff_X_pow, coeff_X]
      split_ifs <;> simp
    rw [coeff_sub]
    refine (natDegree_sub_le _ _).trans (max_le hH (hXp.trans (Nat.zero_le _)))
  -- For any y, evaluate Y = y
  have heval_H : ∀ y : ZMod p, H.map (evalRingHom y) =
      ∏ a : ZMod p, (X - C (f a - a * y) : (ZMod p)[X]) := by
    intro y
    simp only [H, Polynomial.map_prod, Polynomial.map_add, Polynomial.map_X, Polynomial.map_C]
    refine Finset.prod_congr rfl fun a _ => ?_
    simp only [coe_evalRingHom, eval_sub, eval_mul, eval_C, eval_X]
    rw [sub_eq_add_neg (X : (ZMod p)[X]), ← C_neg]
    congr 2; ring
  have heval_g : ∀ y : ZMod p, gXY.map (evalRingHom y) =
      H.map (evalRingHom y) - (X ^ p - X : (ZMod p)[X]) := by
    intro y
    simp [gXY, Polynomial.map_sub, Polynomial.map_pow, Polynomial.map_X]
  -- For m ∈ N, a ↦ f a - a * m is bijective, so g_m = 0
  have hg_vanish : ∀ m ∈ N, ∀ k, (gXY.coeff k).eval m = 0 := by
    intro m hm k
    have hinj : Function.Injective (fun a : ZMod p => f a - a * m) := by
      intro a b hab
      by_contra hne
      have hmD : m ∈ D := by
        simp only [D, Finset.mem_filter, Finset.mem_univ, true_and]
        exact ⟨a, b, hne, by linear_combination hab⟩
      exact (Finset.mem_sdiff.mp hm).2 hmD
    have hbij : Function.Bijective (fun a : ZMod p => f a - a * m) :=
      (Fintype.bijective_iff_injective_and_card _).mpr ⟨hinj, rfl⟩
    have hHm : H.map (evalRingHom m) = X ^ p - X := by
      rw [heval_H]
      have hre : ∏ a : ZMod p, (X - C (f a - a * m) : (ZMod p)[X]) =
          ∏ c : ZMod p, (X - C c : (ZMod p)[X]) :=
        Fintype.prod_bijective _ hbij _ _ fun _ => rfl
      rw [hre, prod_X_sub_C_zmod p]
    have hgm : gXY.map (evalRingHom m) = 0 := by rw [heval_g, hHm, sub_self]
    have := congr_arg (fun q : (ZMod p)[X] => q.coeff k) hgm
    simpa [coeff_map] using this
  -- P(Y) = ∏_{m ∈ N} (Y - m) divides every coefficient of gXY
  set P : (ZMod p)[X] := ∏ m ∈ N, (X - C m)
  have hP_monic : P.Monic := monic_prod_of_monic _ _ fun m _ => monic_X_sub_C m
  have hP_deg : P.natDegree = N.card := by
    rw [natDegree_prod_of_monic _ _ fun m _ => monic_X_sub_C m]
    simp
  have hP_dvd : ∀ k, P ∣ gXY.coeff k := by
    intro k
    refine Finset.prod_dvd_of_coprime ?_ ?_
    · intro a _ b _ hab
      exact isCoprime_X_sub_C_of_isUnit_sub (isUnit_iff_ne_zero.mpr (sub_ne_zero.mpr hab))
    · intro m hm
      rw [dvd_iff_isRoot, IsRoot]
      exact hg_vanish m hm k
  have hgy_deg_le : ∀ y : ZMod p, (gXY.map (evalRingHom y)).natDegree ≤ D.card := by
    intro y
    refine natDegree_le_iff_coeff_eq_zero.mpr fun k hk => ?_
    rw [coeff_map]
    obtain ⟨Q, hQ⟩ := hP_dvd k
    have hcoeff0 : gXY.coeff k = 0 := by
      by_contra hne
      have hQne : Q ≠ 0 := by rintro rfl; simp at hQ; exact hne hQ
      have hdeg := congr_arg natDegree hQ
      rw [natDegree_mul hP_monic.ne_zero hQne, hP_deg] at hdeg
      have := hgXY_deg k
      omega
    simp [hcoeff0]
  -- Analyze each y ∈ D
  have hD_info : ∀ y ∈ D,
      (gXY.map (evalRingHom y)).natDegree = D.card ∧
      2 * D.card = p + 1 ∧
      ∃ u s : ZMod p, (s = 1 ∨ s = -1) ∧
        (H.map (evalRingHom y) = (X - C u) ^ p - (X - C u) +
          C s * ((X - C u) ^ D.card + C s * (X - C u)) ∨
        H.map (evalRingHom y) = (X - C u) ^ p - (X - C u) +
          C (2 * s) * ((X - C u) ^ D.card + C s * (X - C u))) := by
    intro y hy
    set hy_poly : (ZMod p)[X] := H.map (evalRingHom y)
    set gy : (ZMod p)[X] := gXY.map (evalRingHom y)
    have hrel : hy_poly = X ^ p - X + gy := by
      rw [show gy = hy_poly - (X ^ p - X) from heval_g y]; ring
    have hgy_ne : gy ≠ 0 := by
      intro h0
      rw [h0, add_zero] at hrel
      obtain ⟨x₁, x₂, hxne, hslope⟩ := (Finset.mem_filter.mp hy).2
      have hsame : f x₁ - x₁ * y = f x₂ - x₂ * y := by linear_combination hslope
      set r := f x₁ - x₁ * y
      have hdvd2 : (X - C r) ^ 2 ∣ hy_poly := by
        rw [show hy_poly = ∏ a : ZMod p, (X - C (f a - a * y)) from heval_H y]
        have hsub : ({x₁, x₂} : Finset (ZMod p)) ⊆ Finset.univ := Finset.subset_univ _
        have h1 : (∏ a ∈ ({x₁, x₂} : Finset (ZMod p)), (X - C (f a - a * y))) ∣
            ∏ a : ZMod p, (X - C (f a - a * y)) := Finset.prod_dvd_prod_of_subset _ _ _ hsub
        rwa [Finset.prod_pair hxne, ← hsame, ← sq] at h1
      rw [hrel] at hdvd2
      have hder_r : (X - C r) ∣ derivative (X ^ p - X : (ZMod p)[X]) := by
        obtain ⟨Q, hQ⟩ := hdvd2
        rw [hQ, derivative_mul, derivative_pow, derivative_X_sub_C, mul_one]
        refine dvd_add ?_ (dvd_mul_of_dvd_left (dvd_pow_self _ (by norm_num)) _)
        exact dvd_mul_of_dvd_left (dvd_mul_of_dvd_right (dvd_pow_self _ (by norm_num)) _) _
      rw [derivative_sub, derivative_X_pow, derivative_X, ZMod.natCast_self, C_0, zero_mul,
        zero_sub] at hder_r
      rw [dvd_iff_isRoot, IsRoot, eval_neg, eval_one] at hder_r
      exact neg_ne_zero.mpr one_ne_zero hder_r
    have hhy_der_ne : derivative hy_poly ≠ 0 := by
      intro h0
      have hmonic : hy_poly.Monic := by
        rw [show hy_poly = ∏ a : ZMod p, (X - C (f a - a * y)) from heval_H y]
        exact monic_prod_of_monic _ _ fun _ _ => monic_X_sub_C _
      have hdeg_h : hy_poly.natDegree = p := by
        rw [show hy_poly = ∏ a : ZMod p, (X - C (f a - a * y)) from heval_H y,
          natDegree_prod_of_monic _ _ fun _ _ => monic_X_sub_C _]
        simp_rw [natDegree_X_sub_C]
        simp
      have hcoeff0 : ∀ k, 0 < k → k < p → hy_poly.coeff k = 0 := by
        intro k hk0 hkp
        have hc := congr_arg (fun q : (ZMod p)[X] => q.coeff (k - 1)) h0
        rw [coeff_zero, coeff_derivative, show k - 1 + 1 = k by omega] at hc
        have hkcast : ((k - 1 : ℕ) : ZMod p) + 1 = (k : ZMod p) := by
          rw [Nat.cast_sub hk0, Nat.cast_one, sub_add_cancel]
        rw [hkcast] at hc
        have hkne : (k : ZMod p) ≠ 0 := by
          intro h
          have := Nat.le_of_dvd hk0 ((ZMod.natCast_eq_zero_iff k p).mp h)
          omega
        exact (mul_eq_zero.mp hc).resolve_right hkne
      have hpow : hy_poly = (X + C (hy_poly.coeff 0)) ^ p := by
        rw [add_pow_char, ← C_pow, ZMod.pow_card]
        ext k
        by_cases hk0 : k = 0
        · subst hk0; simp [coeff_X_pow, hprime.ne_zero.symm]
        · by_cases hkp : k = p
          · subst hkp
            have := hmonic.coeff_natDegree
            rw [hdeg_h] at this
            simp [this, coeff_X_pow, coeff_C, hprime.ne_zero]
          · by_cases hlt : k < p
            · rw [hcoeff0 k (Nat.pos_of_ne_zero hk0) hlt]
              simp [coeff_X_pow, coeff_C, hk0, hkp]
            · have h1 : hy_poly.coeff k = 0 := coeff_eq_zero_of_natDegree_lt (by omega)
              rw [h1]; simp [coeff_X_pow, coeff_C, hk0, hkp]
      apply hf
      refine ⟨y, -hy_poly.coeff 0, fun a => ?_⟩
      have hrt : hy_poly.eval (f a - a * y) = 0 := by
        rw [show hy_poly = ∏ b : ZMod p, (X - C (f b - b * y)) from heval_H y, eval_prod]
        exact Finset.prod_eq_zero (Finset.mem_univ a) (by simp)
      rw [hpow, eval_pow, eval_add, eval_X, eval_C] at hrt
      have := eq_zero_of_pow_eq_zero hrt
      linear_combination this
    -- Define image S_y, G_y = ∏_{r ∈ S_y} (X - r), F_y = ∏_{r ∈ S_y} (X - r)^(μ_r - 1)
    set S : Finset (ZMod p) := Finset.univ.image (fun a : ZMod p => f a - a * y)
    set μr : ZMod p → ℕ := fun r => (Finset.univ.filter fun a : ZMod p => f a - a * y = r).card
    have hhy_fact : hy_poly = ∏ r ∈ S, (X - C r) ^ μr r := by
      rw [show hy_poly = ∏ a : ZMod p, (X - C (f a - a * y)) from heval_H y]
      rw [← Finset.prod_fiberwise_of_maps_to (g := fun a : ZMod p => f a - a * y) (t := S)
        (fun a ha => Finset.mem_image_of_mem _ ha)]
      refine Finset.prod_congr rfl fun r _ => ?_
      have : ∀ a ∈ Finset.univ.filter (fun a : ZMod p => f a - a * y = r),
          (X - C (f a - a * y) : (ZMod p)[X]) = X - C r := by
        intro a ha; rw [(Finset.mem_filter.mp ha).2]
      rw [Finset.prod_congr rfl this, Finset.prod_const]
    have hμr_pos : ∀ r ∈ S, 1 ≤ μr r := by
      intro r hr
      obtain ⟨a, _, ha⟩ := Finset.mem_image.mp hr
      exact Finset.card_pos.mpr ⟨a, Finset.mem_filter.mpr ⟨Finset.mem_univ a, ha⟩⟩
    have hμr_sum : ∑ r ∈ S, μr r = p := by
      have := Finset.card_eq_sum_card_fiberwise (f := fun a : ZMod p => f a - a * y)
        (s := Finset.univ) (t := S) (fun a ha => Finset.mem_image_of_mem _ ha)
      simpa [μr, ZMod.card] using this.symm
    set G : (ZMod p)[X] := ∏ r ∈ S, (X - C r)
    set F : (ZMod p)[X] := ∏ r ∈ S, (X - C r) ^ (μr r - 1)
    have hG_monic : G.Monic := monic_prod_of_monic _ _ fun _ _ => monic_X_sub_C _
    have hF_monic : F.Monic := monic_prod_of_monic _ _ fun r _ => (monic_X_sub_C r).pow _
    have hG_deg : G.natDegree = S.card := by
      rw [natDegree_prod_of_monic _ _ fun _ _ => monic_X_sub_C _]; simp
    have hF_deg : F.natDegree = p - S.card := by
      rw [natDegree_prod_of_monic _ _ fun r _ => (monic_X_sub_C r).pow _]
      simp only [natDegree_pow, natDegree_X_sub_C, mul_one]
      have : ∑ r ∈ S, (μr r - 1) + S.card = ∑ r ∈ S, μr r := by
        rw [show S.card = ∑ _r ∈ S, 1 by simp, ← Finset.sum_add_distrib]
        exact Finset.sum_congr rfl fun r hr => Nat.sub_add_cancel (hμr_pos r hr)
      omega
    have hGF : G * F = hy_poly := by
      rw [hhy_fact, ← Finset.prod_mul_distrib]
      refine Finset.prod_congr rfl fun r hr => ?_
      rw [← pow_succ', Nat.sub_add_cancel (hμr_pos r hr)]
    -- G ∣ gy
    have hG_dvd_gy : G ∣ gy := by
      refine Finset.prod_dvd_of_coprime ?_ ?_
      · intro a _ b _ hab
        exact isCoprime_X_sub_C_of_isUnit_sub (isUnit_iff_ne_zero.mpr (sub_ne_zero.mpr hab))
      · intro r hr
        rw [dvd_iff_isRoot, IsRoot]
        have hhr : hy_poly.eval r = 0 := by
          rw [hhy_fact, eval_prod]
          exact Finset.prod_eq_zero hr (by simp [zero_pow (show μr r ≠ 0 by have := hμr_pos r hr; omega)])
        have hgr : gy.eval r = hy_poly.eval r - (r ^ p - r) := by
          rw [show gy = hy_poly - (X ^ p - X) from heval_g y, eval_sub, eval_sub, eval_pow, eval_X]
        rw [hgr, hhr, ZMod.pow_card, sub_self, sub_self]
    -- F ∣ derivative hy_poly = derivative gy - 1
    have hF_dvd_der : F ∣ (derivative gy - 1) := by
      have hder_eq : derivative hy_poly = derivative gy - 1 := by
        rw [hrel, derivative_add, derivative_sub, derivative_X_pow, derivative_X,
          ZMod.natCast_self, C_0, zero_mul, zero_sub]
        ring
      rw [← hder_eq]
      refine Finset.prod_dvd_of_coprime ?_ ?_
      · intro a _ b _ hab
        exact (isCoprime_X_sub_C_of_isUnit_sub
          (isUnit_iff_ne_zero.mpr (sub_ne_zero.mpr hab))).pow
      · intro r hr
        have hsplit : hy_poly = (X - C r) ^ μr r * ∏ t ∈ S.erase r, (X - C t) ^ μr t := by
          rw [hhy_fact, ← Finset.mul_prod_erase _ _ hr]
        rw [hsplit, derivative_mul, derivative_pow, derivative_X_sub_C, mul_one]
        refine dvd_add ?_ (dvd_mul_of_dvd_left (pow_dvd_pow _ (Nat.sub_le _ _)) _)
        exact dvd_mul_of_dvd_left (dvd_mul_of_dvd_right (dvd_refl _) _) _
    have hder_ne : derivative gy - 1 ≠ 0 := by
      rwa [show derivative gy - 1 = derivative hy_poly by
        rw [hrel, derivative_add, derivative_sub, derivative_X_pow, derivative_X,
          ZMod.natCast_self, C_0, zero_mul, zero_sub]; ring]
    have hle1 : S.card ≤ gy.natDegree := by
      rw [← hG_deg]; exact natDegree_le_of_dvd hG_dvd_gy hgy_ne
    have hle2 : p - S.card ≤ gy.natDegree - 1 := by
      have h1 : F.natDegree ≤ (derivative gy - 1).natDegree := natDegree_le_of_dvd hF_dvd_der hder_ne
      rw [hF_deg] at h1
      have hgy_pos : 1 ≤ gy.natDegree := by
        by_contra h0; push Not at h0
        have : gy.natDegree = 0 := by omega
        have hd0 : derivative gy = 0 := derivative_of_natDegree_zero this
        rw [hd0, zero_sub] at h1
        simp at h1
        have hSc : S.card ≤ p := by
          calc S.card ≤ Fintype.card (ZMod p) := Finset.card_le_univ S
            _ = p := ZMod.card p
        have hSp : S.card = p := by omega
        rw [hSp] at hle1; omega
      have h2 : (derivative gy - 1).natDegree ≤ gy.natDegree - 1 := by
        refine (natDegree_sub_le _ _).trans (max_le (natDegree_derivative_le gy) (by simp))
      omega
    have hgy_le_D : gy.natDegree ≤ D.card := hgy_deg_le y
    have hgy_eq_D : gy.natDegree = D.card := by omega
    have h2D_eq : 2 * D.card = p + 1 := by omega
    have hS_eq_D : S.card = D.card := by omega
    have hF_eq : F.natDegree = D.card - 1 := by omega
    -- Deduce gy = C c * G and derivative gy - 1 = C (c * d) * F
    set c : ZMod p := gy.leadingCoeff
    have hc_ne : c ≠ 0 := leadingCoeff_ne_zero.mpr hgy_ne
    have hgy_eq : gy = C c * G := by
      obtain ⟨Q, hQ⟩ := hG_dvd_gy
      have hQne : Q ≠ 0 := by rintro rfl; simp at hQ; exact hgy_ne hQ
      have hQdeg : Q.natDegree = 0 := by
        have := congr_arg natDegree hQ
        rw [natDegree_mul hG_monic.ne_zero hQne, hG_deg, hS_eq_D, hgy_eq_D] at this
        omega
      have hQeq : Q = C Q.leadingCoeff := by
        rw [leadingCoeff, hQdeg]; exact eq_C_of_natDegree_eq_zero hQdeg
      have hlc : Q.leadingCoeff = c := by
        have := congr_arg leadingCoeff hQ
        rw [leadingCoeff_mul, hG_monic.leadingCoeff, one_mul] at this
        exact this.symm
      rw [hQ, hQeq, hlc, mul_comm]
    have hd_ne : (D.card : ZMod p) ≠ 0 := by
      intro h
      have := Nat.le_of_dvd (by omega) ((ZMod.natCast_eq_zero_iff D.card p).mp h)
      omega
    have hder_eq : derivative gy - 1 = C (c * (D.card : ZMod p)) * F := by
      obtain ⟨Q, hQ⟩ := hF_dvd_der
      have hQne : Q ≠ 0 := by rintro rfl; simp at hQ; exact hder_ne hQ
      have hder_deg_le : (derivative gy - 1).natDegree ≤ D.card - 1 := by
        refine (natDegree_sub_le _ _).trans (max_le ((natDegree_derivative_le gy).trans (by omega)) (by simp))
      have hQdeg : Q.natDegree = 0 := by
        have := congr_arg natDegree hQ
        rw [natDegree_mul hF_monic.ne_zero hQne, hF_eq] at this
        omega
      have hQeq : Q = C Q.leadingCoeff := by
        rw [leadingCoeff, hQdeg]; exact eq_C_of_natDegree_eq_zero hQdeg
      have hlc : (derivative gy - 1).leadingCoeff = c * (D.card : ZMod p) := by
        rw [hgy_eq, derivative_C_mul]
        have hlcG : (derivative G).coeff (D.card - 1) = (D.card : ZMod p) := by
          rw [coeff_derivative, show D.card - 1 + 1 = D.card by omega]
          have : G.coeff D.card = 1 := by rw [← hS_eq_D, ← hG_deg]; exact hG_monic.coeff_natDegree
          rw [this, one_mul]
          rw [Nat.cast_sub (by omega : 1 ≤ D.card), Nat.cast_one, sub_add_cancel]
        have hcoeff : (C c * derivative G - 1).coeff (D.card - 1) = c * (D.card : ZMod p) := by
          rw [coeff_sub, coeff_C_mul, hlcG, coeff_one, ite_eq_right (by omega), sub_zero]
        have hdeg_eq : (C c * derivative G - 1).natDegree = D.card - 1 := by
          apply le_antisymm
          · refine (natDegree_sub_le _ _).trans (max_le ?_ (by simp))
            exact (natDegree_C_mul_le _ _).trans ((natDegree_derivative_le G).trans (by omega))
          · exact le_natDegree_of_ne_zero (by rw [hcoeff]; exact mul_ne_zero hc_ne hd_ne)
        rw [leadingCoeff, hdeg_eq, hcoeff]
      have hQlc : Q.leadingCoeff = c * (D.card : ZMod p) := by
        have := congr_arg leadingCoeff hQ
        rw [leadingCoeff_mul, hF_monic.leadingCoeff, one_mul, hlc] at this
        exact this.symm
      rw [hQ, hQeq, hQlc, mul_comm]
    -- Derive 2 * G * (derivative G - C μ) = X^p - X
    have h2d : (2 : ZMod p) * (D.card : ZMod p) = 1 := by
      have : ((2 * D.card : ℕ) : ZMod p) = ((p + 1 : ℕ) : ZMod p) := by rw [h2D_eq]
      push_cast at this
      simpa [ZMod.natCast_self] using this
    set μ : ZMod p := c⁻¹ + (2 : ZMod p)⁻¹ * c
    have hode : 2 * G * (derivative G - C μ) = X ^ p - X := by
      have h1 : C (c * (D.card : ZMod p)) * (X ^ p - X + C c * G) = G * (C c * derivative G - 1) := by
        rw [← hgy_eq, ← hrel, ← hGF, show C c * derivative G - 1 = derivative gy - 1 by
          rw [hgy_eq, derivative_C_mul], hder_eq]
        ring
      have hmul := congr_arg (fun q : (ZMod p)[X] => C (2 * c⁻¹) * q) h1
      have hcoef1 : C (2 * c⁻¹) * C (c * (D.card : ZMod p)) = 1 := by
        rw [← C_mul]
        have : 2 * c⁻¹ * (c * (D.card : ZMod p)) = 1 := by
          calc 2 * c⁻¹ * (c * (D.card : ZMod p)) = (2 * (D.card : ZMod p)) * (c⁻¹ * c) := by ring
            _ = 1 * 1 := by rw [h2d, inv_mul_cancel₀ hc_ne]
            _ = 1 := one_mul 1
        rw [this, C_1]
      have hcoef2 : C (2 * c⁻¹) * (C c * derivative G - 1) - C (2 * c⁻¹) * C (c * (D.card : ZMod p)) * C c =
          2 * (derivative G - C μ) := by
        rw [hcoef1, one_mul]
        simp only [C_mul, C_add, C_ofNat, μ]
        have hc_inv : C c⁻¹ * C c = (1 : (ZMod p)[X]) := by rw [← C_mul, inv_mul_cancel₀ hc_ne, C_1]
        have h2_inv : C (2 : ZMod p) * C (2 : ZMod p)⁻¹ = (1 : (ZMod p)[X]) := by
          rw [← C_mul, mul_inv_cancel₀ h2ne, C_1]
        calc C 2 * C c⁻¹ * (C c * derivative G - 1) - C c
            = C 2 * (C c⁻¹ * C c) * derivative G - C 2 * C c⁻¹ - C c := by ring
          _ = C 2 * derivative G - C 2 * C c⁻¹ - (C 2 * C (2 : ZMod p)⁻¹) * C c := by
              rw [hc_inv, mul_one, h2_inv, one_mul]
          _ = C 2 * (derivative G - (C c⁻¹ + C (2 : ZMod p)⁻¹ * C c)) := by ring
          _ = 2 * (derivative G - (C c⁻¹ + C (2 : ZMod p)⁻¹ * C c)) := by rw [C_ofNat]
      calc 2 * G * (derivative G - C μ)
          = G * (2 * (derivative G - C μ)) := by ring
        _ = G * (C (2 * c⁻¹) * (C c * derivative G - 1) - C (2 * c⁻¹) * C (c * (D.card : ZMod p)) * C c) := by
            rw [hcoef2]
        _ = C (2 * c⁻¹) * (G * (C c * derivative G - 1)) -
            C (2 * c⁻¹) * C (c * (D.card : ZMod p)) * (C c * G) := by ring
        _ = C (2 * c⁻¹) * (C (c * (D.card : ZMod p)) * (X ^ p - X + C c * G)) -
            C (2 * c⁻¹) * C (c * (D.card : ZMod p)) * (C c * G) := by rw [← h1]
        _ = (C (2 * c⁻¹) * C (c * (D.card : ZMod p))) * (X ^ p - X) := by ring
        _ = X ^ p - X := by rw [hcoef1, one_mul]
    obtain ⟨u, s, hs, hG_form, hμ_form⟩ :=
      classify_half_poly p hp5 G μ (by rw [hG_deg, hS_eq_D]; exact h2D_eq) hG_monic hode
    rw [hG_deg, hS_eq_D] at hG_form
    have hc_eq : c = s ∨ c = 2 * s := by
      have hquad : (c - s) * (c - 2 * s) = 0 := by
        have h1 : c⁻¹ + (2 : ZMod p)⁻¹ * c = (3 / 2 : ZMod p) * s := hμ_form
        have h2 := congr_arg (fun z => 2 * c * z) h1
        have h3 : 2 + c ^ 2 = 3 * s * c := by
          field_simp [h2ne, hc_ne] at h2
          linear_combination h2
        have hss : s ^ 2 = 1 := by rcases hs with rfl | rfl <;> ring
        linear_combination h3 + 2 * hss
      rcases mul_eq_zero.mp hquad with h | h
      · left; linear_combination h
      · right; linear_combination h
    refine ⟨hgy_eq_D, h2D_eq, u, s, hs, ?_⟩
    rcases hc_eq with hcs | hc2s
    · left; rw [hrel, hgy_eq, hcs, hG_form]
      have : X ^ p - X = (X - C u) ^ p - (X - C u) := by
        rw [sub_pow_char, ← C_pow, ZMod.pow_card]; ring
      rw [this]
    · right; rw [hrel, hgy_eq, hc2s, hG_form]
      have : X ^ p - X = (X - C u) ^ p - (X - C u) := by
        rw [sub_pow_char, ← C_pow, ZMod.pow_card]; ring
      rw [this]
  -- Extract 2 * D.card = p + 1
  obtain ⟨y₀, hy₀⟩ := Finset.card_pos.mp (by omega : 0 < D.card)
  have h2D_eq : 2 * D.card = p + 1 := (hD_info y₀ hy₀).2.1
  -- Show Case A (c = s) is impossible
  have hcaseB : ∀ y ∈ D, ∃ u s : ZMod p, (s = 1 ∨ s = -1) ∧
      H.map (evalRingHom y) = (X - C u) * ((X - C u) ^ (D.card - 1) + C s) ^ 2 := by
    intro y hy
    obtain ⟨_, _, u, s, hs, hAB⟩ := hD_info y hy
    rcases hAB with hA | hB
    · exfalso
      have hss : s ^ 2 = 1 := by rcases hs with rfl | rfl <;> ring
      have hpow_eq : H.map (evalRingHom y) = (X - C u) ^ D.card * ((X - C u) ^ (D.card - 1) + C s) := by
        rw [hA]
        have h1 : (X - C u) ^ D.card * (X - C u) ^ (D.card - 1) = (X - C u : (ZMod p)[X]) ^ p := by
          rw [← pow_add, show D.card + (D.card - 1) = p by omega]
        have h2 : C s * C s = (1 : (ZMod p)[X]) := by rw [← C_mul, ← sq, hss, C_1]
        calc (X - C u) ^ p - (X - C u) + C s * ((X - C u) ^ D.card + C s * (X - C u))
            = (X - C u) ^ p + C s * (X - C u) ^ D.card + (C s * C s - 1) * (X - C u) := by ring
          _ = (X - C u) ^ D.card * (X - C u) ^ (D.card - 1) + C s * (X - C u) ^ D.card := by
              rw [h2, sub_self, zero_mul, add_zero, h1]
          _ = (X - C u) ^ D.card * ((X - C u) ^ (D.card - 1) + C s) := by ring
      set L : Finset (ZMod p) := Finset.univ.filter fun a : ZMod p => f a - a * y = u
      have hL_card : D.card ≤ L.card := by
        have hmult1 : D.card ≤ (H.map (evalRingHom y)).rootMultiplicity u := by
          rw [hpow_eq, rootMultiplicity_mul]
          · have hm1 : D.card ≤ ((X - C u : (ZMod p)[X]) ^ D.card).rootMultiplicity u := by
              rw [rootMultiplicity_X_sub_C_pow]
            omega
          · apply mul_ne_zero (pow_ne_zero _ (X_sub_C_ne_zero u))
            intro hz
            have := congr_arg (fun q : (ZMod p)[X] => q.eval u) hz
            simp [zero_pow (by omega : D.card - 1 ≠ 0)] at this
            rcases hs with rfl | rfl <;> simp at this
        have hmult2 : (H.map (evalRingHom y)).rootMultiplicity u = L.card := by
          rw [heval_H y, rootMult_finset_prod _ _ u fun a _ => X_sub_C_ne_zero _]
          have : ∑ a : ZMod p, (X - C (f a - a * y)).rootMultiplicity u =
              ∑ a : ZMod p, if f a - a * y = u then 1 else 0 := by
            refine Finset.sum_congr rfl fun a _ => ?_
            rw [rootMultiplicity_X_sub_C]
            by_cases h : f a - a * y = u
            · simp [h]
            · simp [h, Ne.symm h]
          rw [this, Finset.sum_boole]
          simp [L]
        omega
      have hL_lt : L.card < p := by
        by_contra hge
        push Not at hge
        have hall : ∀ a : ZMod p, a ∈ L := by
          have : L = Finset.univ := Finset.eq_univ_of_card L (le_antisymm (by simpa [ZMod.card] using Finset.card_le_univ L) (by simpa [ZMod.card] using hge))
          intro a; rw [this]; exact Finset.mem_univ a
        apply hf
        refine ⟨y, u, fun a => ?_⟩
        have := (Finset.mem_filter.mp (hall a)).2
        linear_combination this
      obtain ⟨a₀, ha₀⟩ : ∃ a₀ : ZMod p, a₀ ∉ L := by
        by_contra hall; push Not at hall
        have : L.card = p := by
          rw [Finset.eq_univ_iff_forall.mpr hall, Finset.card_univ, ZMod.card]
        omega
      have ha₀_ne : f a₀ - a₀ * y ≠ u := fun h => ha₀ (Finset.mem_filter.mpr ⟨Finset.mem_univ a₀, h⟩)
      set slopes : Finset (ZMod p) := L.image fun a => (f a - f a₀) / (a - a₀)
      have hslopes_sub : insert y slopes ⊆ D := by
        intro m hm
        rcases Finset.mem_insert.mp hm with rfl | hm'
        · exact hy
        · obtain ⟨a, haL, rfl⟩ := Finset.mem_image.mp hm'
          have hane : a ≠ a₀ := fun h => ha₀ (h ▸ haL)
          simp only [D, Finset.mem_filter, Finset.mem_univ, true_and]
          exact ⟨a, a₀, hane, by field_simp [sub_ne_zero.mpr hane]⟩
      have hy_not : y ∉ slopes := by
        intro hmem
        obtain ⟨a, haL, hmeq⟩ := Finset.mem_image.mp hmem
        have hane : a ≠ a₀ := fun h => ha₀ (h ▸ haL)
        have h1 : f a - f a₀ = y * (a - a₀) := by
          rw [← hmeq]; field_simp [sub_ne_zero.mpr hane]
        have h2 : f a - a * y = u := (Finset.mem_filter.mp haL).2
        apply ha₀_ne; linear_combination h2 - h1
      have hinj : Set.InjOn (fun a => (f a - f a₀) / (a - a₀)) L := by
        intro a ha b hb hab
        have hane : a ≠ a₀ := fun h => ha₀ (h ▸ ha)
        have hbne : b ≠ a₀ := fun h => ha₀ (h ▸ hb)
        set m := (f a - f a₀) / (a - a₀)
        have hma : f a - f a₀ = m * (a - a₀) := by dsimp [m]; field_simp [sub_ne_zero.mpr hane]
        have hmb : f b - f a₀ = m * (b - a₀) := by
          have : m = (f b - f a₀) / (b - a₀) := hab
          rw [this]; exact (div_mul_cancel₀ _ (sub_ne_zero.mpr hbne)).symm
        have hya : f a - a * y = u := (Finset.mem_filter.mp ha).2
        have hyb : f b - b * y = u := (Finset.mem_filter.mp hb).2
        have hprod : (y - m) * (a - b) = 0 := by linear_combination hma - hmb - hya + hyb
        have hym : y - m ≠ 0 := by
          intro hz
          apply hy_not
          refine Finset.mem_image.mpr ⟨a, ha, ?_⟩
          linear_combination -hz
        exact sub_eq_zero.mp ((mul_eq_zero.mp hprod).resolve_left hym)
      have hcard_le := Finset.card_le_card hslopes_sub
      rw [Finset.card_insert_of_notMem hy_not, Finset.card_image_of_injOn hinj] at hcard_le
      omega
    · refine ⟨u, s, hs, ?_⟩
      rw [hB]
      have hss : s ^ 2 = 1 := by rcases hs with rfl | rfl <;> ring
      have h1 : (X - C u) * ((X - C u) ^ (D.card - 1)) ^ 2 = (X - C u : (ZMod p)[X]) ^ p := by
        rw [← pow_mul, ← pow_succ', show (D.card - 1) * 2 + 1 = p by omega]
      have h2 : (X - C u) * (X - C u) ^ (D.card - 1) = (X - C u : (ZMod p)[X]) ^ D.card := by
        rw [← pow_succ', show D.card - 1 + 1 = D.card by omega]
      have h3 : C s ^ 2 = (1 : (ZMod p)[X]) := by rw [← C_pow, hss, C_1]
      calc (X - C u) ^ p - (X - C u) + C (2 * s) * ((X - C u) ^ D.card + C s * (X - C u))
          = (X - C u) ^ p + 2 * C s * (X - C u) ^ D.card + (2 * C s ^ 2 - 1) * (X - C u) := by
              rw [C_mul, C_ofNat]; ring
        _ = (X - C u) * ((X - C u) ^ (D.card - 1)) ^ 2 +
            2 * C s * ((X - C u) * (X - C u) ^ (D.card - 1)) +
            C s ^ 2 * (X - C u) := by rw [h1, h2, h3]; ring
        _ = (X - C u) * ((X - C u) ^ (D.card - 1) + C s) ^ 2 := by ring
  -- Count ordered pairs (x, z) with x ≠ z
  set pairs := Finset.univ.filter fun q : ZMod p × ZMod p => q.1 ≠ q.2
  have hpairs_card : pairs.card = p * (p - 1) := by
    have : pairs = Finset.univ.offDiag := by ext ⟨a, b⟩; simp [pairs]
    rw [this, Finset.offDiag_card, Finset.card_univ, ZMod.card]
    rw [Nat.mul_sub_left_distrib, mul_one]
  set slope : ZMod p × ZMod p → ZMod p := fun q => (f q.1 - f q.2) / (q.1 - q.2)
  have hmaps : ∀ q ∈ pairs, slope q ∈ D := by
    intro ⟨a, b⟩ hq
    have hne : a ≠ b := (Finset.mem_filter.mp hq).2
    simp only [D, Finset.mem_filter, Finset.mem_univ, true_and]
    exact ⟨a, b, hne, by dsimp [slope]; field_simp [sub_ne_zero.mpr hne]⟩
  have hsum_pairs : pairs.card = ∑ y ∈ D, (pairs.filter fun q => slope q = y).card :=
    Finset.card_eq_sum_card_fiberwise hmaps
  have hfiber_le : ∀ y ∈ D, (pairs.filter fun q => slope q = y).card ≤ p - 1 := by
    intro y hy
    obtain ⟨u, s, hs, hHy⟩ := hcaseB y hy
    have hs_ne : s ≠ 0 := by rcases hs with rfl | rfl <;> norm_num
    set S : Finset (ZMod p) := Finset.univ.image fun a : ZMod p => f a - a * y
    set μr : ZMod p → ℕ := fun r => (Finset.univ.filter fun a : ZMod p => f a - a * y = r).card
    have hmult : ∀ r : ZMod p, (H.map (evalRingHom y)).rootMultiplicity r = μr r := by
      intro r
      rw [heval_H y, rootMult_finset_prod _ _ r fun a _ => X_sub_C_ne_zero _]
      have : ∑ a : ZMod p, (X - C (f a - a * y)).rootMultiplicity r =
          ∑ a : ZMod p, if f a - a * y = r then 1 else 0 := by
        refine Finset.sum_congr rfl fun a _ => ?_
        rw [rootMultiplicity_X_sub_C]
        by_cases h : f a - a * y = r
        · simp [h]
        · simp [h, Ne.symm h]
      rw [this, Finset.sum_boole]; simp [μr]
    have hu_mult : μr u = 1 := by
      rw [← hmult u, hHy, rootMultiplicity_mul]
      · rw [rootMultiplicity_X_sub_C_self]
        have hq0 : (((X - C u) ^ (D.card - 1) + C s) ^ 2).eval u ≠ 0 := by
          simp [zero_pow (by omega : D.card - 1 ≠ 0), hs_ne]
        rw [rootMultiplicity_eq_zero hq0, add_zero]
      · apply mul_ne_zero (X_sub_C_ne_zero u) (pow_ne_zero 2 _)
        intro hz
        have := congr_arg (fun q : (ZMod p)[X] => q.eval u) hz
        simp [zero_pow (by omega : D.card - 1 ≠ 0), hs_ne] at this
    have hall_le2 : ∀ r : ZMod p, μr r ≤ 2 := by
      intro r
      rw [← hmult r, hHy]
      by_cases hru : r = u
      · rw [hru, ← hHy, hmult u, hu_mult]; omega
      · rw [rootMultiplicity_mul]
        · have h1 : (X - C u).rootMultiplicity r = 0 :=
            rootMultiplicity_eq_zero (by simp [sub_ne_zero.mpr hru])
          rw [h1, zero_add]
          set Q : (ZMod p)[X] := (X - C u) ^ (D.card - 1) + C s
          have hQne : Q ≠ 0 := by
            intro hz
            have := congr_arg (fun q : (ZMod p)[X] => q.eval u) hz
            simp [Q, zero_pow (by omega : D.card - 1 ≠ 0), hs_ne] at this
          rw [sq, rootMultiplicity_mul (mul_ne_zero hQne hQne)]
          have hQle : Q.rootMultiplicity r ≤ 1 := by
            by_contra hgt; push Not at hgt
            have hrQ : Q.eval r = 0 := (rootMultiplicity_pos hQne).mp (by omega)
            have hrQ' : (derivative Q).eval r = 0 := by
              have hdvd : (X - C r) ^ 2 ∣ Q := (le_rootMultiplicity_iff hQne).mp hgt
              obtain ⟨T, hT⟩ := hdvd
              rw [hT, derivative_mul, derivative_pow, derivative_X_sub_C, mul_one]
              simp
            have hderQ : derivative Q = C ((D.card - 1 : ℕ) : ZMod p) * (X - C u) ^ (D.card - 2) := by
              dsimp [Q]
              rw [derivative_add, derivative_pow, derivative_X_sub_C, mul_one, derivative_C, add_zero]
              rfl
            rw [hderQ, eval_mul, eval_C, eval_pow, eval_sub, eval_X, eval_C] at hrQ'
            have hd1_ne : ((D.card - 1 : ℕ) : ZMod p) ≠ 0 := by
              intro h
              have := Nat.le_of_dvd (by omega) ((ZMod.natCast_eq_zero_iff (D.card - 1) p).mp h)
              omega
            have hpow0 := (mul_eq_zero.mp hrQ').resolve_left hd1_ne
            exact hru (sub_eq_zero.mp (eq_zero_of_pow_eq_zero hpow0))
          omega
        · apply mul_ne_zero (X_sub_C_ne_zero u) (pow_ne_zero 2 _)
          intro hz
          have := congr_arg (fun q : (ZMod p)[X] => q.eval u) hz
          simp [zero_pow (by omega : D.card - 1 ≠ 0), hs_ne] at this
    have hsum_μ : ∑ r ∈ S, μr r = p := by
      have := Finset.card_eq_sum_card_fiberwise (f := fun a : ZMod p => f a - a * y)
        (s := Finset.univ) (t := S) (fun a ha => Finset.mem_image_of_mem _ ha)
      simpa [μr, ZMod.card] using this.symm
    have hfib_eq : (pairs.filter fun q => slope q = y).card = ∑ r ∈ S, μr r * (μr r - 1) := by
      have hmap_r : ∀ q ∈ pairs.filter (fun q => slope q = y), f q.1 - q.1 * y ∈ S :=
        fun q _ => Finset.mem_image_of_mem _ (Finset.mem_univ q.1)
      rw [Finset.card_eq_sum_card_fiberwise hmap_r]
      refine Finset.sum_congr rfl fun r _ => ?_
      set A := Finset.univ.filter fun a : ZMod p => f a - a * y = r
      have heq_set : (pairs.filter (fun q => slope q = y)).filter (fun q => f q.1 - q.1 * y = r) =
          A.offDiag := by
        ext ⟨a, b⟩
        simp only [Finset.mem_filter, pairs, Finset.mem_univ, true_and, Finset.mem_offDiag, A]
        constructor
        · rintro ⟨⟨hne, hslope⟩, ha⟩
          have h1 : f a - f b = y * (a - b) := by
            dsimp [slope] at hslope; rw [← hslope]; field_simp [sub_ne_zero.mpr hne]
          exact ⟨ha, by linear_combination ha - h1, hne⟩
        · rintro ⟨ha, hb, hne⟩
          refine ⟨⟨hne, ?_⟩, ha⟩
          dsimp [slope]
          have h1 : f a - f b = y * (a - b) := by linear_combination ha - hb
          rw [h1]; field_simp [sub_ne_zero.mpr hne]
      rw [heq_set, Finset.offDiag_card, Nat.mul_sub_left_distrib, mul_one]
    rw [hfib_eq]
    have hsum_le : ∑ r ∈ S, μr r * (μr r - 1) ≤ ∑ r ∈ S, (μr r - 1) * 2 := by
      refine Finset.sum_le_sum fun r _ => ?_
      have := hall_le2 r
      nlinarith
    have hsum_sub : ∑ r ∈ S, (μr r - 1) = p - S.card := by
      have hpos : ∀ r ∈ S, 1 ≤ μr r := by
        intro r hr
        obtain ⟨a, _, ha⟩ := Finset.mem_image.mp hr
        exact Finset.card_pos.mpr ⟨a, Finset.mem_filter.mpr ⟨Finset.mem_univ a, ha⟩⟩
      have : ∑ r ∈ S, (μr r - 1) + S.card = ∑ r ∈ S, μr r := by
        rw [show S.card = ∑ _r ∈ S, 1 by simp, ← Finset.sum_add_distrib]
        exact Finset.sum_congr rfl fun r hr => Nat.sub_add_cancel (hpos r hr)
      omega
    have hS_ge : D.card ≤ S.card := by
      -- S has size D.card since every r ∈ S has μr r ≤ 2 and u has μr u = 1
      have h1 : p ≤ 1 + 2 * (S.card - 1) := by
        have huS : u ∈ S := by
          have : 0 < μr u := by omega
          obtain ⟨a, ha⟩ := Finset.card_pos.mp this
          exact Finset.mem_image.mpr ⟨a, Finset.mem_univ a, (Finset.mem_filter.mp ha).2⟩
        have hsum_split : ∑ r ∈ S, μr r = μr u + ∑ r ∈ S.erase u, μr r :=
          (Finset.add_sum_erase S μr huS).symm
        rw [hsum_μ, hu_mult] at hsum_split
        have hle : ∑ r ∈ S.erase u, μr r ≤ ∑ _r ∈ S.erase u, 2 :=
          Finset.sum_le_sum fun r _ => hall_le2 r
        rw [Finset.sum_const, smul_eq_mul, Finset.card_erase_of_mem huS] at hle
        omega
      omega
    rw [← Finset.sum_mul, hsum_sub] at hsum_le
    omega
  have htot : p * (p - 1) ≤ D.card * (p - 1) := by
    rw [← hpairs_card, hsum_pairs]
    calc ∑ y ∈ D, (pairs.filter fun q => slope q = y).card
        ≤ ∑ _y ∈ D, (p - 1) := Finset.sum_le_sum hfiber_le
      _ = D.card * (p - 1) := by simp
  have hp_le_D : p ≤ D.card := Nat.le_of_mul_le_mul_right htot (by omega)
  omega
