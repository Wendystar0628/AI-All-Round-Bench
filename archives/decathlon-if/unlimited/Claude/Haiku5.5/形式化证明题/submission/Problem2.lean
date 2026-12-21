import Mathlib

open Polynomial Finset

/-- 有限域 `ZMod p` 上 `∑ x^(p-1) = -1`。 -/
lemma p2_sum_pow_pred (p : ℕ) [hp : Fact p.Prime] : ∑ x : ZMod p, x ^ (p - 1) = -1 := by
  have h2 : 2 ≤ p := hp.out.two_le
  have hx : ∀ x : ZMod p, x ^ (p - 1) = 1 - (if x = 0 then 1 else 0) := by
    intro x
    by_cases hx0 : x = 0
    · subst hx0
      simp [zero_pow (show p - 1 ≠ 0 by omega)]
    · simp [hx0, ZMod.pow_card_sub_one_eq_one hx0]
  rw [Finset.sum_congr rfl (fun x _ => hx x), Finset.sum_sub_distrib]
  simp [ZMod.card]

/-- 有限域 `ZMod p` 上 `0 ≤ i < p-1` 时幂和为零。 -/
lemma p2_sum_pow_lt (p : ℕ) [hp : Fact p.Prime] {i : ℕ} (hi : i < p - 1) :
    ∑ x : ZMod p, x ^ i = 0 := by
  exact FiniteField.sum_pow_lt_card_sub_one (K := ZMod p) i (by rw [ZMod.card]; exact hi)

/-- 次数小于 `p` 的多项式在 `ZMod p` 上的求和公式。 -/
lemma p2_sum_eval (p : ℕ) [hp : Fact p.Prime] (G : (ZMod p)[X]) (hG : G.natDegree < p) :
    ∑ x : ZMod p, G.eval x = -G.coeff (p - 1) := by
  have h2 : 2 ≤ p := hp.out.two_le
  calc ∑ x : ZMod p, G.eval x
      = ∑ x : ZMod p, ∑ k ∈ range p, G.coeff k * x ^ k :=
        Finset.sum_congr rfl (fun x _ => eval_eq_sum_range' hG x)
    _ = ∑ k ∈ range p, G.coeff k * ∑ x : ZMod p, x ^ k := by
        rw [Finset.sum_comm]
        apply Finset.sum_congr rfl
        intro k _
        rw [Finset.mul_sum]
    _ = G.coeff (p - 1) * ∑ x : ZMod p, x ^ (p - 1) := by
        refine Finset.sum_eq_single (p - 1) ?_ ?_
        · intro k hk hne
          have hk' : k < p := Finset.mem_range.mp hk
          rw [p2_sum_pow_lt p (by omega), mul_zero]
        · intro h
          exact absurd (Finset.mem_range.mpr (show p - 1 < p by omega)) h
    _ = -G.coeff (p - 1) := by rw [p2_sum_pow_pred p]; ring

/-- 算术引理：`i = ⌈h/c⌉` 满足所需的三个不等式。 -/
lemma p2_witness_arith (h c : ℕ) (hh : 1 ≤ h) (hc : 1 ≤ c) (hD : c + 1 ≤ 2 * h) :
    1 ≤ (h + c - 1) / c ∧ (h + c - 1) / c * (c + 1) ≤ 2 * h ∧
      h ≤ (h + c - 1) / c * c := by
  obtain ⟨h', rfl⟩ : ∃ h', h = h' + 1 := ⟨h - 1, by omega⟩
  obtain ⟨c', rfl⟩ : ∃ c', c = c' + 1 := ⟨c - 1, by omega⟩
  have e : h' + 1 + (c' + 1) - 1 = h' + c' + 1 := by omega
  rw [e]
  have hdm := Nat.div_add_mod (h' + c' + 1) (c' + 1)
  have hmod := Nat.mod_lt (h' + c' + 1) (Nat.succ_pos c')
  have hmul := Nat.div_mul_le_self (h' + c' + 1) (c' + 1)
  generalize hq : (h' + c' + 1) / (c' + 1) = q at hdm hmul ⊢
  generalize hr : (h' + c' + 1) % (c' + 1) = r at hdm hmod
  have hq0 : 1 ≤ q := by
    by_contra hcon
    have h0 : q = 0 := by omega
    rw [h0, mul_zero, zero_add] at hdm
    omega
  have hr' : r ≤ c' := by omega
  refine ⟨hq0, ?_, ?_⟩
  · rcases Nat.lt_or_ge c' h' with hcase | hcase
    · -- 此时 D ≤ h（c' < h'）
      by_contra hcon
      push_neg at hcon
      nlinarith [Nat.mul_le_mul_left (c' + 1)
          (show 2 * (h' + 1) + 1 ≤ q * (c' + 1 + 1) by omega),
        Nat.mul_le_mul_left (c' + 1 + 1) hmul,
        Nat.mul_le_mul_left c' (show c' + 1 ≤ h' by omega)]
    · -- 此时 D > h（h' ≤ c'），故 q = 1
      have hq1 : q ≤ 1 := by
        by_contra hcon
        nlinarith [Nat.mul_le_mul_left (c' + 1) (show 2 ≤ q by omega)]
      have hq1' : q = 1 := by omega
      subst hq1'
      omega
  · nlinarith [hdm, hr']

/-- 存在见证 `(i, j)`：`i ≥ 1`，`i + j ≤ h`，且 `∑ x^j f(x)^i ≠ 0`。 -/
lemma p2_exists_witness (p : ℕ) [hp : Fact p.Prime] (hp3 : 3 ≤ p) (f : ZMod p → ZMod p)
    (hf : ¬ ∃ a b : ZMod p, ∀ x, f x = a * x + b) :
    ∃ i j : ℕ, 1 ≤ i ∧ i + j ≤ (p - 1) / 2 ∧ ∑ x : ZMod p, x ^ j * (f x) ^ i ≠ 0 := by
  have hodd : p % 2 = 1 := (hp.out.eq_two_or_odd).resolve_left (by omega)
  obtain ⟨h, hh⟩ : ∃ h, p = 2 * h + 1 := ⟨p / 2, by omega⟩
  have hh1 : 1 ≤ h := by omega
  have hpm : (p - 1) / 2 = h := by omega
  rw [hpm]
  obtain ⟨fp, hfp_def⟩ : ∃ fp : (ZMod p)[X],
      fp = Lagrange.interpolate (Finset.univ : Finset (ZMod p)) id f := ⟨_, rfl⟩
  have hfp : ∀ x, fp.eval x = f x := by
    intro x
    rw [hfp_def]
    exact Lagrange.eval_interpolate_at_node (r := f) (v := id)
      (s := (Finset.univ : Finset (ZMod p))) (fun a _ b _ hab => hab) (Finset.mem_univ x)
  have hdeg : fp.degree < (p : WithBot ℕ) := by
    rw [hfp_def]
    have := Lagrange.degree_interpolate_lt (r := f) (v := id)
      (s := (Finset.univ : Finset (ZMod p))) (fun a _ b _ hab => hab)
    simpa [ZMod.card] using this
  have hdegN : fp.natDegree < p := by
    by_cases h0 : fp = 0
    · rw [h0, natDegree_zero]; omega
    · exact (natDegree_lt_iff_degree_lt h0).2 hdeg
  have hD2 : 2 ≤ fp.natDegree := by
    by_contra hcon
    apply hf
    refine ⟨fp.coeff 1, fp.coeff 0, fun x => ?_⟩
    rw [← hfp x]
    have e := eq_X_add_C_of_natDegree_le_one (show fp.natDegree ≤ 1 by omega)
    conv_lhs => rw [e]
    simp
  obtain ⟨c, hc⟩ : ∃ c, fp.natDegree = c + 1 := ⟨fp.natDegree - 1, by omega⟩
  have hc1 : 1 ≤ c := by omega
  have hDle : c + 1 ≤ 2 * h := by omega
  have hfp0 : fp ≠ 0 := by
    intro h0
    rw [h0, natDegree_zero] at hc
    omega
  have hlc : fp.leadingCoeff ≠ 0 := leadingCoeff_ne_zero.2 hfp0
  obtain ⟨ha1, hb1, hc1'⟩ := p2_witness_arith h c hh1 hc1 hDle
  obtain ⟨i, hi⟩ : ∃ i, i = (h + c - 1) / c := ⟨_, rfl⟩
  rw [← hi] at ha1 hb1 hc1'
  obtain ⟨j, hj⟩ : ∃ j, j = 2 * h - i * (c + 1) := ⟨_, rfl⟩
  have hmul : i * (c + 1) = i * c + i := by ring
  have hij : i * (c + 1) + j = 2 * h := by omega
  refine ⟨i, j, ha1, by omega, ?_⟩
  have hGdeg : (X ^ j * fp ^ i).natDegree < p := by
    have h1 : (X ^ j * fp ^ i).natDegree ≤ (X ^ j).natDegree + (fp ^ i).natDegree :=
      natDegree_mul_le
    rw [natDegree_X_pow, natDegree_pow, hc] at h1
    omega
  have hsum_eq : ∑ x : ZMod p, x ^ j * (f x) ^ i = -(fp.leadingCoeff ^ i) := by
    have e1 : ∑ x : ZMod p, x ^ j * (f x) ^ i = ∑ x : ZMod p, (X ^ j * fp ^ i).eval x := by
      apply Finset.sum_congr rfl
      intro x _
      simp only [eval_mul, eval_pow, eval_X, hfp x]
    have hcoef : (X ^ j * fp ^ i).coeff (p - 1) = (fp ^ i).coeff (i * (c + 1)) := by
      have hp1 : p - 1 = i * (c + 1) + j := by omega
      rw [hp1]
      exact coeff_X_pow_mul (fp ^ i) j (i * (c + 1))
    have hnd : (fp ^ i).natDegree = i * (c + 1) := by rw [natDegree_pow, hc]
    have hlcoef : (fp ^ i).coeff (i * (c + 1)) = fp.leadingCoeff ^ i := by
      rw [← hnd, coeff_natDegree, leadingCoeff_pow]
    rw [e1, p2_sum_eval p _ hGdeg, hcoef, hlcoef]
  rw [hsum_eq]
  exact neg_ne_zero.2 (pow_ne_zero _ hlc)

theorem problem2 (p : ℕ) [Fact p.Prime] (hp : 2 < p)
    (f : ZMod p → ZMod p)
    (hf : ¬ ∃ a b : ZMod p, ∀ x, f x = a * x + b) :
    p + 3 ≤ 2 * Set.ncard {m : ZMod p |
      ∃ x y : ZMod p, x ≠ y ∧ f x - f y = m * (x - y)} := by
  classical
  have hp3 : 3 ≤ p := hp
  have hprime : p.Prime := Fact.out
  obtain ⟨i, j, hi, hij, hsum⟩ := p2_exists_witness p hp3 f hf
  have hodd : p % 2 = 1 := (hprime.eq_two_or_odd).resolve_left (by omega)
  obtain ⟨h, hh⟩ : ∃ h, p = 2 * h + 1 := ⟨p / 2, by omega⟩
  have hpm : (p - 1) / 2 = h := by omega
  rw [hpm] at hij
  obtain ⟨t, ht⟩ : ∃ t, t = i + j := ⟨_, rfl⟩
  have ht1 : 1 ≤ t := by omega
  have hth : t ≤ h := by omega
  have htp : t < p - 1 := by omega
  obtain ⟨S, hS⟩ : ∃ S : ℕ → ZMod p, ∀ k, S k = ∑ x : ZMod p, x ^ k * (f x) ^ (t - k) :=
    ⟨fun k => ∑ x : ZMod p, x ^ k * (f x) ^ (t - k), fun k => rfl⟩
  have hSt : S t = 0 := by
    rw [hS, Nat.sub_self]
    simp only [pow_zero, mul_one]
    exact p2_sum_pow_lt p htp
  have hSj : S j ≠ 0 := by
    rw [hS, show t - j = i by omega]
    exact hsum
  obtain ⟨Φ, hΦ⟩ : ∃ Φ : (ZMod p)[X],
      Φ = ∑ k ∈ range t, C ((t.choose k : ZMod p) * (-1) ^ k * S k) * X ^ k :=
    ⟨_, rfl⟩
  have hbin : ∀ k, k ≤ t → ((t.choose k : ℕ) : ZMod p) ≠ 0 := by
    intro k hk h0
    rw [ZMod.natCast_eq_zero_iff] at h0
    have h1 : p ∣ Nat.factorial t := by
      rw [← Nat.choose_mul_factorial_mul_factorial hk]
      exact Dvd.dvd.mul_right (Dvd.dvd.mul_right h0 _) _
    have h2 := (Nat.Prime.dvd_factorial hprime).1 h1
    omega
  have hΦeval : ∀ m : ZMod p, Φ.eval m = ∑ x : ZMod p, (f x - m * x) ^ t := by
    intro m
    symm
    have expand : ∀ x : ZMod p, (f x - m * x) ^ t
        = ∑ k ∈ range (t + 1),
            (t.choose k : ZMod p) * (-m) ^ k * (x ^ k * (f x) ^ (t - k)) := by
      intro x
      rw [show f x - m * x = -m * x + f x by ring, add_pow]
      apply Finset.sum_congr rfl
      intro k _
      ring
    calc ∑ x : ZMod p, (f x - m * x) ^ t
        = ∑ x : ZMod p, ∑ k ∈ range (t + 1),
            (t.choose k : ZMod p) * (-m) ^ k * (x ^ k * (f x) ^ (t - k)) :=
          Finset.sum_congr rfl (fun x _ => expand x)
      _ = ∑ k ∈ range (t + 1), (t.choose k : ZMod p) * (-m) ^ k * S k := by
          rw [Finset.sum_comm]
          apply Finset.sum_congr rfl
          intro k _
          rw [hS, Finset.mul_sum]
      _ = ∑ k ∈ range t, (t.choose k : ZMod p) * (-m) ^ k * S k := by
          rw [Finset.sum_range_succ, hSt, mul_zero, add_zero]
      _ = Φ.eval m := by
          rw [hΦ]
          simp only [eval_finsetSum, eval_mul, eval_C, eval_pow, eval_X]
          apply Finset.sum_congr rfl
          intro k _
          rw [neg_pow]
          ring
  have hΦne : Φ ≠ 0 := by
    intro h0
    have hjt : j ∈ range t := Finset.mem_range.mpr (by omega)
    have hcoef : Φ.coeff j = (t.choose j : ZMod p) * (-1) ^ j * S j := by
      rw [hΦ, finsetSum_coeff]
      simp only [coeff_C_mul_X_pow]
      rw [Finset.sum_ite_eq, if_pos hjt]
    have hc0 : (t.choose j : ZMod p) * (-1) ^ j * S j ≠ 0 :=
      mul_ne_zero (mul_ne_zero (hbin j (by omega))
        (pow_ne_zero _ (neg_ne_zero.2 one_ne_zero))) hSj
    apply hc0
    rw [← hcoef, h0, coeff_zero]
  have hΦdeg : Φ.natDegree ≤ t - 1 := by
    rw [hΦ]
    apply natDegree_sum_le_of_forall_le
    intro k hk
    have hk' : k < t := Finset.mem_range.mp hk
    exact (natDegree_C_mul_X_pow_le _ _).trans (by omega)
  obtain ⟨D, hD⟩ : ∃ D : Set (ZMod p),
      D = {m : ZMod p | ∃ x y : ZMod p, x ≠ y ∧ f x - f y = m * (x - y)} := ⟨_, rfl⟩
  have hΦroots : Dᶜ ⊆ ((Φ.roots.toFinset : Finset (ZMod p)) : Set (ZMod p)) := by
    intro m hm
    have hm' : ¬ ∃ x y : ZMod p, x ≠ y ∧ f x - f y = m * (x - y) := by
      rw [hD] at hm
      exact hm
    rw [Finset.mem_coe, Multiset.mem_toFinset, Polynomial.mem_roots hΦne]
    show Φ.eval m = 0
    rw [hΦeval m]
    have hinj : Function.Injective (fun x : ZMod p => f x - m * x) := by
      intro x y hxy
      have hxy' : f x - m * x = f y - m * y := hxy
      by_contra hne
      exact hm' ⟨x, y, hne, by linear_combination hxy'⟩
    have hbij : Function.Bijective (fun x : ZMod p => f x - m * x) :=
      hinj.bijective_of_finite
    have hsumeq : ∑ x : ZMod p, (f x - m * x) ^ t = ∑ y : ZMod p, y ^ t :=
      Fintype.sum_bijective (fun x : ZMod p => f x - m * x) hbij
        (fun x => (f x - m * x) ^ t) (fun y => y ^ t) (fun x => rfl)
    rw [hsumeq, p2_sum_pow_lt p htp]
  have hnat : Nat.card (ZMod p) = p := by
    rw [Nat.card_eq_fintype_card, ZMod.card]
  have hcount := Set.ncard_add_ncard_compl D
  rw [hnat] at hcount
  have hle := Set.ncard_le_ncard hΦroots (Finset.finite_toSet _)
  rw [Set.ncard_coe_finset] at hle
  have hr := Multiset.toFinset_card_le Φ.roots
  have hc := Polynomial.card_roots' Φ
  rw [← hD]
  omega
