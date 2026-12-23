import Mathlib.FieldTheory.Finite.Basic
import Mathlib.LinearAlgebra.Lagrange
import Mathlib.Data.Set.Card
import Mathlib.Data.Nat.Choose.Basic
import Mathlib.Data.Nat.Prime.Factorial
import Mathlib.Tactic.Ring
import Mathlib.Tactic.Linarith

open Polynomial Finset

/-- Power sums over `ZMod p` for small exponents. -/
lemma sum_pow_zmod (p : ℕ) [Fact p.Prime] (n : ℕ) (hn : n < 2 * (p - 1)) :
    ∑ x : ZMod p, x ^ n = if n = p - 1 then -1 else 0 := by
  have hp : p.Prime := Fact.out
  have hp2 := hp.two_le
  have hsmall : ∀ m < p - 1, ∑ x : ZMod p, x ^ m = 0 := by
    intro m hm
    apply FiniteField.sum_pow_lt_card_sub_one
    rwa [ZMod.card]
  rcases lt_trichotomy n (p - 1) with h | h | h
  · rw [if_neg h.ne, hsmall n h]
  · rw [if_pos h, h]
    have h1 : ∀ x : ZMod p, x ^ (p - 1) = if x = 0 then 0 else 1 := by
      intro x
      split_ifs with hx
      · rw [hx, zero_pow (by omega)]
      · exact ZMod.pow_card_sub_one_eq_one hx
    simp only [h1]
    rw [sum_ite, sum_const_zero, zero_add, sum_const, filter_ne']
    rw [card_erase_of_mem (mem_univ _), card_univ, ZMod.card, nsmul_eq_mul, mul_one,
      Nat.cast_sub (by omega), ZMod.natCast_self]
    simp
  · rw [if_neg h.ne']
    have h1 : ∀ x : ZMod p, x ^ n = x ^ (n - (p - 1)) := by
      intro x
      by_cases hx : x = 0
      · rw [hx, zero_pow (by omega), zero_pow (by omega)]
      · conv_lhs => rw [show n = (p - 1) + (n - (p - 1)) by omega]
        rw [pow_add, ZMod.pow_card_sub_one_eq_one hx, one_mul]
    simp only [h1]
    exact hsmall _ (by omega)

theorem problem2 (p : ℕ) [Fact p.Prime] (hp : 2 < p)
    (f : ZMod p → ZMod p)
    (hf : ¬ ∃ a b : ZMod p, ∀ x, f x = a * x + b) :
    p + 3 ≤ 2 * Set.ncard {m : ZMod p |
      ∃ x y : ZMod p, x ≠ y ∧ f x - f y = m * (x - y)} := by
  classical
  have hpp : p.Prime := Fact.out
  set D : Finset (ZMod p) := univ.filter
    (fun m => ∃ x y : ZMod p, x ≠ y ∧ f x - f y = m * (x - y)) with hD
  have hDset : {m : ZMod p | ∃ x y : ZMod p, x ≠ y ∧ f x - f y = m * (x - y)} = ↑D := by
    ext m
    simp [hD]
  rw [hDset, Set.ncard_coe_finset]
  set N := D.card with hN
  have hmemD : ∀ x y : ZMod p, x ≠ y → (f x - f y) / (x - y) ∈ D := by
    intro x y hxy
    rw [hD, mem_filter]
    refine ⟨mem_univ _, x, y, hxy, ?_⟩
    rw [div_mul_cancel₀]
    exact sub_ne_zero.mpr hxy
  -- at least two directions
  have hN2 : 2 ≤ N := by
    set m0 := (f 1 - f 0) / (1 - 0) with hm0
    have h1 : ¬ ∀ x, f x = m0 * x + f 0 := fun h => hf ⟨m0, f 0, h⟩
    rw [not_forall] at h1
    obtain ⟨x, hx⟩ := h1
    have hx0 : x ≠ 0 := by
      rintro rfl
      apply hx
      ring
    set m1 := (f x - f 0) / (x - 0) with hm1
    have hne : m1 ≠ m0 := by
      intro h
      apply hx
      rw [← h, hm1, sub_zero, div_mul_cancel₀ _ hx0]
      ring
    have : 1 < D.card := one_lt_card.mpr
      ⟨m1, hmemD x 0 hx0, m0, hmemD 1 0 one_ne_zero, hne⟩
    omega
  by_contra hcon
  have hNle : 2 * N ≤ p + 1 := by
    have hodd : p % 2 = 1 := by
      rcases hpp.eq_two_or_odd with h | h
      · omega
      · exact h
    omega
  -- the power sums vanish
  have hvanish : ∀ i j : ℕ, i + j ≤ p - N → i + j ≤ p - 2 →
      ∑ x : ZMod p, x ^ j * (f x) ^ i = 0 := by
    intro i j h1 h2
    obtain ⟨k, hk⟩ : ∃ k, k = i + j := ⟨_, rfl⟩
    set P : (ZMod p)[X] := ∑ x : ZMod p, (C (-x) * X + C (f x)) ^ k with hP
    have hcoeff : ∀ t, P.coeff t = ∑ x : ZMod p, (-x) ^ t * (f x) ^ (k - t) * (k.choose t) := by
      intro t
      rw [hP, finset_sum_coeff]
      refine sum_congr rfl fun x _ => ?_
      rw [add_pow, finset_sum_coeff]
      have : ∀ s, ((C (-x) * X) ^ s * C (f x) ^ (k - s) * (k.choose s : (ZMod p)[X])).coeff t
          = if t = s then (-x) ^ s * (f x) ^ (k - s) * (k.choose s) else 0 := by
        intro s
        have e : (C (-x) * X) ^ s * C (f x) ^ (k - s) * (k.choose s : (ZMod p)[X])
            = C ((-x) ^ s * (f x) ^ (k - s) * (k.choose s)) * X ^ s := by
          rw [mul_pow, C_mul, C_mul, C_pow, C_pow, map_natCast]
          ring
        rw [e, coeff_C_mul_X_pow]
      simp only [this]
      rw [sum_ite_eq]
      split_ifs with h
      · rfl
      · rw [mem_range] at h
        rw [Nat.choose_eq_zero_of_lt (by omega)]
        simp
    have hPzero : P = 0 := by
      by_cases hk0 : k = 0
      · rw [hP, hk0]
        simp
      apply eq_zero_of_natDegree_lt_card_of_eval_eq_zero' P Dᶜ
      · intro m hm
        rw [mem_compl] at hm
        have hinj : Function.Injective (fun x => f x - m * x) := by
          intro x y hxy
          by_contra hne
          apply hm
          rw [hD, mem_filter]
          refine ⟨mem_univ _, x, y, hne, ?_⟩
          simp only at hxy
          linear_combination hxy
        have hbij := Finite.injective_iff_bijective.mp hinj
        rw [hP, eval_finsetSum]
        have : ∀ x : ZMod p, eval m ((C (-x) * X + C (f x)) ^ k) = (f x - m * x) ^ k := by
          intro x
          simp only [eval_pow, eval_add, eval_mul, eval_C, eval_X]
          ring
        simp only [this]
        rw [Fintype.sum_bijective (fun x => f x - m * x) hbij
          (fun x => (f x - m * x) ^ k) (fun y => y ^ k) (fun _ => rfl)]
        rw [sum_pow_zmod p k (by omega), if_neg (by omega)]
      · have hdeg : P.natDegree ≤ k - 1 := by
          rw [natDegree_le_iff_coeff_eq_zero]
          intro t ht
          rw [hcoeff t]
          rcases eq_or_lt_of_le (show k ≤ t by omega) with h | h
          · subst h
            simp only [Nat.sub_self, pow_zero, mul_one, Nat.choose_self, Nat.cast_one]
            have : ∑ x : ZMod p, (-x) ^ k = (-1) ^ k * ∑ x : ZMod p, x ^ k := by
              rw [mul_sum]
              exact sum_congr rfl fun x _ => neg_pow x k
            rw [this, sum_pow_zmod p k (by omega), if_neg (by omega), mul_zero]
          · simp [Nat.choose_eq_zero_of_lt h]
        have hc : Dᶜ.card = p - N := by
          rw [card_compl, ZMod.card]
        omega
    have hj := hcoeff j
    rw [hPzero, coeff_zero] at hj
    have hch : ((k.choose j : ℕ) : ZMod p) ≠ 0 := by
      rw [Ne, ZMod.natCast_eq_zero_iff]
      intro hdvd
      have hjk : j ≤ k := by omega
      have h3 : p ∣ k.factorial := by
        rw [← Nat.choose_mul_factorial_mul_factorial hjk]
        exact dvd_mul_of_dvd_left (dvd_mul_of_dvd_left hdvd _) _
      rw [Nat.Prime.dvd_factorial hpp] at h3
      omega
    have hsum : ∑ x : ZMod p, (-x) ^ j * (f x) ^ (k - j) * (k.choose j)
        = ((-1) ^ j * (k.choose j)) * ∑ x : ZMod p, x ^ j * (f x) ^ i := by
      rw [mul_sum]
      refine sum_congr rfl fun x _ => ?_
      rw [neg_pow x j, show k - j = i by omega]
      ring
    rw [hsum] at hj
    rcases mul_eq_zero.mp hj.symm with h | h
    · rcases mul_eq_zero.mp h with h | h
      · exact absurd h (pow_ne_zero _ (neg_ne_zero.mpr one_ne_zero))
      · exact absurd h hch
    · exact h
  -- interpolation
  set g : (ZMod p)[X] := Lagrange.interpolate univ id f with hg
  have hgeval : ∀ x, g.eval x = f x := by
    intro x
    exact Lagrange.eval_interpolate_at_node f (Function.injective_id.injOn) (mem_univ x)
  set d := g.natDegree with hd
  have hdeg : ∀ i, 1 ≤ i → i ≤ p - N → i * d ≤ p - 1 → i * d ≤ N + i - 2 := by
    intro i hi1 hiN hid
    by_contra hlt
    have hgi : (g ^ i).natDegree = i * d := by rw [natDegree_pow]
    have hg0 : g ^ i ≠ 0 := by
      apply pow_ne_zero
      intro h
      have : d = 0 := by rw [hd, h, natDegree_zero]
      rw [this, mul_zero] at hlt
      omega
    have hlead : (g ^ i).coeff (i * d) ≠ 0 := by
      rw [← hgi]
      exact leadingCoeff_ne_zero.mpr hg0
    apply hlead
    set j := p - 1 - i * d with hj
    have hsum := hvanish i j (by omega) (by omega)
    have hexp : ∑ x : ZMod p, x ^ j * (f x) ^ i = -(g ^ i).coeff (i * d) := by
      have h1 : ∀ x : ZMod p, x ^ j * (f x) ^ i
          = ∑ n ∈ range (i * d + 1), (g ^ i).coeff n * x ^ (n + j) := by
        intro x
        rw [← hgeval x, ← eval_pow, eval_eq_sum_range, hgi, mul_sum]
        refine sum_congr rfl fun n _ => ?_
        rw [pow_add]
        ring
      simp only [h1]
      rw [sum_comm]
      have h2 : ∀ n ∈ range (i * d + 1), ∑ x : ZMod p, (g ^ i).coeff n * x ^ (n + j)
          = if i * d = n then -(g ^ i).coeff n else 0 := by
        intro n hn
        rw [mem_range] at hn
        rw [← mul_sum, sum_pow_zmod p (n + j) (by omega)]
        by_cases h : i * d = n
        · rw [if_pos h, if_pos (by omega)]
          ring
        · rw [if_neg h, if_neg (by omega), mul_zero]
      rw [sum_congr rfl h2, sum_ite_eq, if_pos (mem_range.mpr (Nat.lt_succ_self _))]
    rw [hexp] at hsum
    exact neg_eq_zero.mp hsum
  -- degree of g
  have hdp : d ≤ p - 1 := by
    have h1 : g.degree < (univ : Finset (ZMod p)).card :=
      Lagrange.degree_interpolate_lt f (Function.injective_id.injOn)
    rw [card_univ, ZMod.card] at h1
    by_cases h0 : g = 0
    · rw [hd, h0, natDegree_zero]
      omega
    have := (natDegree_lt_iff_degree_lt h0).mpr h1
    omega
  have hd1 : d ≤ N - 1 := by
    have := hdeg 1 le_rfl (by omega) (by omega)
    omega
  have hd2 : 2 ≤ d := by
    by_contra h
    apply hf
    refine ⟨g.coeff 1, g.coeff 0, fun x => ?_⟩
    have h1 : g.natDegree ≤ 1 := by omega
    rw [← hgeval x]
    conv_lhs => rw [eq_X_add_C_of_natDegree_le_one h1]
    simp
  set i := (p - 1) / d with hi
  have hid : i * d ≤ p - 1 := Nat.div_mul_le_self _ _
  have hid2 : p - 1 < (i + 1) * d := by
    have h1 := Nat.div_add_mod (p - 1) d
    have h2 := Nat.mod_lt (p - 1) (show 0 < d by omega)
    rw [← hi] at h1
    nlinarith
  have hi2 : 2 ≤ i := by
    rw [hi, Nat.le_div_iff_mul_le (by omega)]
    omega
  have hiN : i ≤ p - N := by
    have : i * 2 ≤ p - 1 := le_trans (Nat.mul_le_mul_left _ hd2) hid
    omega
  have hfinal := hdeg i (by omega) hiN hid
  -- arithmetic
  obtain ⟨a, ha⟩ : ∃ a, i = a + 2 := ⟨i - 2, by omega⟩
  obtain ⟨b, hb⟩ : ∃ b, d = b + 2 := ⟨d - 2, by omega⟩
  rw [ha, hb] at hfinal hid2 hid
  have e1 : (a + 2) * (b + 2) = a * b + 2 * a + 2 * b + 4 := by ring
  have e2 : (a + 2 + 1) * (b + 2) = a * b + 2 * a + 3 * b + 6 := by ring
  rw [e1] at hfinal hid
  rw [e2] at hid2
  have hab0 : a * b = 0 := by omega
  rcases Nat.mul_eq_zero.mp hab0 with h | h
  · omega
  · omega
