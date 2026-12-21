import Mathlib.NumberTheory.DirichletCharacter.Orthogonality
import Mathlib.FieldTheory.IsAlgClosed.AlgebraicClosure
import Mathlib.RingTheory.RootsOfUnity.AlgebraicallyClosed
import Mathlib.RingTheory.ZMod.Torsion
import Mathlib.FieldTheory.Finite.Basic
import Mathlib.NumberTheory.ArithmeticFunction.Misc
import Mathlib.Data.Finset.NatDivisors
import Mathlib.Data.Nat.Squarefree
import Mathlib.Algebra.Polynomial.Roots
import Mathlib.Algebra.Polynomial.BigOperators

open Finset Polynomial
open scoped Pointwise

private lemma card_divisors_squarefree (m : ℕ) (hm : Squarefree m) :
    m.divisors.card = 2 ^ m.primeFactors.card := by
  have hm0 : m ≠ 0 := by
    intro h
    subst m
    simp at hm
  rw [Nat.card_divisors hm0]
  have hprod :
      (∀ q ∈ m.primeFactors, m.factorization q + 1 = 2) := by
    intro q hq
    have hqp : q.Prime := Nat.prime_of_mem_primeFactors hq
    have hqd : q ∣ m := Nat.dvd_of_mem_primeFactors hq
    have hfac : m.factorization q = 1 :=
      Nat.factorization_eq_one_of_squarefree hm hqp hqd
    omega
  calc
    (m.primeFactors.prod fun q => m.factorization q + 1)
        = m.primeFactors.prod fun _ => 2 := Finset.prod_congr rfl hprod
    _ = 2 ^ m.primeFactors.card := by simp

private lemma sum_divisors_prime_mul {R : Type*} [AddCommMonoid R]
    {p m : ℕ} (hp : p.Prime) (hcop : p.Coprime m) (f : ℕ → R) :
    (∑ d ∈ (p * m).divisors, f d) =
      (∑ e ∈ m.divisors, f e) + (∑ e ∈ m.divisors, f (p * e)) := by
  have hnotdvd : ¬ p ∣ m := (hp.coprime_iff_not_dvd.mp hcop)
  have hmul : p.divisors * m.divisors =
      m.divisors ∪ m.divisors.image (fun e => p * e) := by
    ext d
    rw [Finset.mem_mul, hp.divisors, Finset.mem_union, Finset.mem_image]
    constructor
    · rintro ⟨a, haMem, b, hb, rfl⟩
      simp only [Finset.mem_insert, Finset.mem_singleton] at haMem
      rcases haMem with rfl | rfl
      · left
        simpa using hb
      · right
        exact ⟨b, hb, rfl⟩
    · intro hd
      rcases hd with hb | ⟨e, he, rfl⟩
      · exact ⟨1, by simp, d, hb, by simp⟩
      · exact ⟨p, by simp, e, he, rfl⟩
  have hdisj : Disjoint m.divisors (m.divisors.image (fun e => p * e)) := by
    rw [Finset.disjoint_left]
    intro d hd hdimg
    rcases Finset.mem_image.mp hdimg with ⟨e, he, rfl⟩
    have hdvd : p * e ∣ m := Nat.dvd_of_mem_divisors hd
    have hpdvd : p ∣ m := dvd_trans (dvd_mul_right p e) hdvd
    exact hnotdvd hpdvd
  rw [Nat.divisors_mul, hmul, Finset.sum_union hdisj,
    Finset.sum_image]
  · intro x hx y hy hxy
    exact Nat.mul_left_cancel hp.pos hxy

private lemma card_divisors_prime_mul {p m : ℕ} (hp : p.Prime)
    (hcop : p.Coprime m) :
    (p * m).divisors.card = 2 * m.divisors.card := by
  have h := sum_divisors_prime_mul hp hcop (fun _ : ℕ => (1 : ℕ))
  have h' : (p * m).divisors.card =
      m.divisors.card + m.divisors.card := by
    simpa using h
  omega

private lemma card_divisors_filter_mod_eq_zero_mul_prime {r m : ℕ} (hr : r.Prime)
    (hm0 : m ≠ 0) :
    (((r * m).divisors.filter (fun e => e % r = 0)).card) = m.divisors.card := by
  have hset : (r * m).divisors.filter (fun e => e % r = 0) =
      m.divisors.image (fun d => r * d) := by
    ext e
    constructor
    · intro he
      rw [Finset.mem_filter] at he
      rcases he with ⟨hdiv, hmod⟩
      have hdvd : e ∣ r * m := Nat.dvd_of_mem_divisors hdiv
      have hrvd : r ∣ e := Nat.dvd_of_mod_eq_zero hmod
      rcases hrvd with ⟨d, rfl⟩
      rw [Finset.mem_image]
      refine ⟨d, ?_, rfl⟩
      have hdm : d ∣ m := Nat.dvd_of_mul_dvd_mul_left hr.pos hdvd
      exact Nat.mem_divisors.mpr ⟨hdm, hm0⟩
    · intro he
      rw [Finset.mem_image] at he
      rcases he with ⟨d, hd, rfl⟩
      rw [Finset.mem_filter]
      have hdm : d ∣ m := Nat.dvd_of_mem_divisors hd
      constructor
      · exact Nat.mem_divisors.mpr
          ⟨mul_dvd_mul_left r hdm, mul_ne_zero hr.ne_zero hm0⟩
      · exact Nat.mul_mod_right r d
  rw [hset, Finset.card_image_of_injective]
  intro x y hxy
  exact Nat.mul_left_cancel hr.pos hxy

-- temporary main statement with sorry
theorem problem5 (n p r m : ℕ) (hn : 0 < n) (hs : Squarefree n)
    (hr : r.Prime) (hf : r = 2 ^ (2 ^ m) + 1)
    (hp : p.Prime) (hpn : p ∣ n) (hpr : Nat.ModEq r p 1)
    (ha : ∀ x : ℤ, (n : ℤ) ∣ (∑ d ∈ n.divisors, x ^ d) - (n.divisors.card : ℤ) * x) :
    ∀ d ∈ n.divisors, Nat.ModEq r d 1 := by
  have hr_sub : r - 1 = 2 ^ (2 ^ m) := by
    rw [hf]
    simp
  have hp1 : 1 < p := hp.one_lt
  haveI : Fact p.Prime := ⟨hp⟩
  haveI : NeZero p := ⟨hp.ne_zero⟩
  let m := n / p
  have hn_eq : n = p * m := by
    exact (Nat.mul_div_cancel' hpn).symm
  have hm_pos : 0 < m := by
    by_contra hm0
    have : m = 0 := Nat.eq_zero_of_not_pos hm0
    rw [this, mul_zero] at hn_eq
    omega
  have hm_sq : Squarefree m := by
    refine hs.squarefree_of_dvd ?_
    rw [hn_eq]
    exact ⟨p, by ring⟩
  have hnot_dvd : ¬ p ∣ m := by
    intro hpm
    have hp2 : p * p ∣ n := by
      rw [hn_eq]
      rcases hpm with ⟨k, hk⟩
      rw [hk]
      exact ⟨k, by ring⟩
    have hsq := (Nat.squarefree_iff_prime_squarefree.mp hs) p hp
    exact hsq hp2
  have hcop : p.Coprime m := hp.coprime_iff_not_dvd.mpr hnot_dvd
  have hcard_n : n.divisors.card = 2 * m.divisors.card := by
    rw [hn_eq]
    exact card_divisors_prime_mul hp hcop
  have hp_odd : p ≠ 2 := by
    intro hp2
    subst p
    have hle : 1 ≤ 2 := by norm_num
    have hdvd : r ∣ 2 - 1 := (Nat.modEq_iff_dvd' hle).mp hpr.symm
    have hrle : r ≤ 1 := Nat.le_of_dvd (by norm_num) hdvd
    have hr2 : 2 ≤ r := hr.two_le
    omega
  have htwo_ne : (2 : ZMod p) ≠ 0 := by
    intro hzero
    have hdvd : p ∣ 2 := (ZMod.natCast_eq_zero_iff 2 p).mp hzero
    have hpgt : 2 < p := by
      have hp2 : 2 ≤ p := hp.two_le
      omega
    have hle : p ≤ 2 := Nat.le_of_dvd (by norm_num) hdvd
    omega
  have hcong : ∀ x : ZMod p,
      (∑ e ∈ m.divisors, x ^ e) =
        (m.divisors.card : ZMod p) * x := by
    intro x
    rcases ha (x.val : ℤ) with ⟨q, hq⟩
    have hn0 : (n : ZMod p) = 0 :=
      (ZMod.natCast_eq_zero_iff n p).mpr hpn
    have hAcast :
        (((∑ d ∈ n.divisors, ((x.val : ℤ) ^ d)) -
          (n.divisors.card : ℤ) * (x.val : ℤ) : ℤ) : ZMod p) = 0 := by
      rw [hq]
      simp only [Int.cast_mul, Int.cast_natCast, hn0, zero_mul]
    have hsum0 :
        (∑ d ∈ n.divisors, x ^ d) -
          (n.divisors.card : ZMod p) * x = 0 := by
      have h := hAcast
      simp only [Int.cast_sub, Int.cast_sum, Int.cast_pow,
        Int.cast_natCast, Int.cast_mul] at h
      rw [ZMod.natCast_zmod_val x] at h
      exact h
    have hsum : (∑ d ∈ n.divisors, x ^ d) =
        (n.divisors.card : ZMod p) * x := sub_eq_zero.mp hsum0
    have hsplit := sum_divisors_prime_mul hp hcop
      (fun d : ℕ => x ^ d)
    rw [← hn_eq] at hsplit
    rw [hsplit] at hsum
    have hpowers : (∑ e ∈ m.divisors, x ^ (p * e)) =
        (∑ e ∈ m.divisors, x ^ e) := by
      refine Finset.sum_congr rfl ?_
      intro e he
      rw [pow_mul, ZMod.pow_card]
    rw [hpowers, hcard_n] at hsum
    have hsum2 : (2 : ZMod p) * (∑ e ∈ m.divisors, x ^ e) =
        (2 : ZMod p) * ((m.divisors.card : ZMod p) * x) := by
      have htmp := hsum
      push_cast at htmp
      calc
        (2 : ZMod p) * (∑ e ∈ m.divisors, x ^ e)
            = (∑ e ∈ m.divisors, x ^ e) + (∑ e ∈ m.divisors, x ^ e) := by ring
        _ = (2 * (m.divisors.card : ZMod p)) * x := htmp
        _ = (2 : ZMod p) * ((m.divisors.card : ZMod p) * x) := by ring
    exact mul_left_cancel₀ htwo_ne hsum2
  have hrp : r ∣ p - 1 := by
    have h := (Nat.modEq_iff_dvd' hp1.le).mp hpr.symm
    exact h
  haveI : NeZero (p - 1) := ⟨by omega⟩
  haveI : NeZero r := ⟨hr.ne_zero⟩
  haveI : HasEnoughRootsOfUnity (ZMod p) r :=
    HasEnoughRootsOfUnity.of_dvd (ZMod p) hrp
  obtain ⟨ζ, hζ⟩ := HasEnoughRootsOfUnity.exists_isPrimitiveRoot (ZMod p) r
  let Q : (ZMod p)[X] :=
    (∑ e ∈ m.divisors, (X : (ZMod p)[X]) ^ (e % r)) -
      C (m.divisors.card : ZMod p) * X
  have hfinj : Function.Injective (fun k : Fin r => ζ ^ (k : ℕ)) := by
    intro i j hij
    exact Fin.ext (hζ.pow_inj i.isLt j.isLt hij)
  have hevalQ : ∀ k : Fin r, Q.eval (ζ ^ (k : ℕ)) = 0 := by
    intro k
    have hpowr : (ζ ^ (k : ℕ)) ^ r = 1 := by
      rw [← pow_mul, mul_comm (k : ℕ) r, pow_mul, hζ.pow_eq_one, one_pow]
    have hpow : ∀ e : ℕ, (ζ ^ (k : ℕ)) ^ (e % r) =
        (ζ ^ (k : ℕ)) ^ e := by
      intro e
      exact (pow_eq_pow_mod e hpowr).symm
    have hc := hcong (ζ ^ (k : ℕ))
    dsimp [Q]
    rw [Polynomial.eval_sub, Polynomial.eval_finsetSum]
    simp [hpow, hc]
  have hQdeg : Q.natDegree < r := by
    have hsum_deg :
        (∑ e ∈ m.divisors, (X : (ZMod p)[X]) ^ (e % r)).natDegree ≤ r - 1 := by
      refine natDegree_sum_le_of_forall_le _ _ ?_
      intro e he
      have hmod : e % r < r := Nat.mod_lt _ hr.pos
      have hle := natDegree_X_pow_le (R := ZMod p) (e % r)
      omega
    have hterm_deg : (C (m.divisors.card : ZMod p) * X).natDegree ≤ 1 := by
      have h := (natDegree_C_mul_le (m.divisors.card : ZMod p) (X : (ZMod p)[X]))
      have hX : (X : (ZMod p)[X]).natDegree ≤ 1 := by
        simpa using natDegree_X_le (R := ZMod p)
      exact h.trans (by simpa using hX)
    have hQle : Q.natDegree ≤ r - 1 := by
      have hsub := natDegree_sub_le
        (∑ e ∈ m.divisors, (X : (ZMod p)[X]) ^ (e % r))
        (C (m.divisors.card : ZMod p) * X)
      have hr2 : 2 ≤ r := hr.two_le
      have hle1 : 1 ≤ r - 1 := by omega
      exact hsub.trans (max_le hsum_deg (hterm_deg.trans hle1))
    have hrpos : 0 < r := hr.pos
    omega
  have hQzero : Q = 0 := by
    refine eq_zero_of_natDegree_lt_card_of_eval_eq_zero Q hfinj hevalQ ?_
    simpa using hQdeg
  let CRes : ℕ → ℕ := fun a =>
    (m.divisors.filter (fun e => e % r = a)).card
  have hcoeff : ∀ a : ℕ,
      Q.coeff a = (CRes a : ZMod p) -
        (if a = 1 then (m.divisors.card : ZMod p) else 0) := by
    intro a
    dsimp [Q]
    rw [Polynomial.coeff_sub]
    have hsum : (∑ e ∈ m.divisors, (X : (ZMod p)[X]) ^ (e % r)).coeff a =
        (CRes a : ZMod p) := by
      dsimp [CRes]
      rw [Polynomial.finsetSum_coeff]
      simp only [Polynomial.coeff_X_pow]
      have hfilter : (∑ e ∈ m.divisors, if a = e % r then (1 : ZMod p) else 0) =
          ((m.divisors.filter (fun e => e % r = a)).card : ZMod p) := by
        rw [Finset.sum_boole]
        simp [eq_comm]
      exact hfilter
    have hterm : (C (m.divisors.card : ZMod p) * X : (ZMod p)[X]).coeff a =
        if a = 1 then (m.divisors.card : ZMod p) else 0 := by
      rw [Polynomial.coeff_C_mul]
      by_cases ha1 : a = 1
      · subst a
        simp
      · have hne1a : ¬ (1 = a) := fun h => ha1 h.symm
        have hxa : (X : (ZMod p)[X]).coeff a = 0 := by
          simp [Polynomial.coeff_X, hne1a]
        rw [hxa, mul_zero, if_neg ha1]
    rw [hsum, hterm]
  have hC_zero : ∀ a : ℕ, a < r → a ≠ 1 → (CRes a : ZMod p) = 0 := by
    intro a haLt haNe
    have hcoeff0 : Q.coeff a = 0 := by
      rw [hQzero]
      simp
    rw [hcoeff a] at hcoeff0
    have hif : (if a = 1 then (m.divisors.card : ZMod p) else 0) = 0 := by
      rw [if_neg haNe]
    rw [hif, sub_zero] at hcoeff0
    exact hcoeff0
  have hC_one : (CRes 1 : ZMod p) = (m.divisors.card : ZMod p) := by
    have hcoeff0 : Q.coeff 1 = 0 := by
      rw [hQzero]
      simp
    rw [hcoeff 1] at hcoeff0
    simpa using sub_eq_zero.mp hcoeff0
  have hr_not_dvd_m : ¬ r ∣ m := by
    intro hrm
    let m1 := m / r
    have hm_eq : m = r * m1 := (Nat.mul_div_cancel' hrm).symm
    have hm1_pos : 0 < m1 := by
      by_contra h
      have h0 : m1 = 0 := Nat.eq_zero_of_not_pos h
      rw [h0, mul_zero] at hm_eq
      omega
    have hC0 := hC_zero 0 hr.pos (by norm_num : (0 : ℕ) ≠ (1 : ℕ))
    have hC0eq : CRes 0 = m1.divisors.card := by
      dsimp [CRes]
      rw [hm_eq]
      exact card_divisors_filter_mod_eq_zero_mul_prime (r := r) (m := m1) hr
        (ne_of_gt hm1_pos)
    have hcardzero : (m1.divisors.card : ZMod p) = 0 := by
      rw [hC0eq] at hC0
      exact hC0
    have hp_dvd_card : p ∣ m1.divisors.card :=
      (ZMod.natCast_eq_zero_iff m1.divisors.card p).mp hcardzero
    have hm1_sq : Squarefree m1 := by
      refine hm_sq.squarefree_of_dvd ?_
      exact ⟨r, by rw [hm_eq, mul_comm]⟩
    rw [card_divisors_squarefree m1 hm1_sq] at hp_dvd_card
    have hp_dvd_two : p ∣ 2 := hp.dvd_of_dvd_pow hp_dvd_card
    have hp_eq_two : p = 2 :=
      (Nat.prime_dvd_prime_iff_eq hp Nat.prime_two).mp hp_dvd_two
    exact hp_odd hp_eq_two
  let K := AlgebraicClosure (ZMod p)
  haveI : Fact r.Prime := ⟨hr⟩
  have hcard_ne_K : (m.divisors.card : K) ≠ 0 := by
    have hcardpow := card_divisors_squarefree m hm_sq
    have hp_not_dvd_card : ¬ p ∣ m.divisors.card := by
      rw [hcardpow]
      intro hdvd
      have hp_dvd2 : p ∣ 2 := hp.dvd_of_dvd_pow hdvd
      have hp_eq2 : p = 2 :=
        (Nat.prime_dvd_prime_iff_eq hp Nat.prime_two).mp hp_dvd2
      exact hp_odd hp_eq2
    intro hzero
    have hpdiv : p ∣ m.divisors.card :=
      (CharP.cast_eq_zero_iff K p m.divisors.card).mp hzero
    exact hp_not_dvd_card hpdiv
  have hCK_zero : ∀ a : ℕ, a < r → a ≠ 1 → (CRes a : K) = 0 := by
    intro a haLt haNe
    have h := hC_zero a haLt haNe
    have hmap := congrArg (algebraMap (ZMod p) K) h
    simpa using hmap
  have hCK_one : (CRes 1 : K) = (m.divisors.card : K) := by
    have h := hC_one
    have hmap := congrArg (algebraMap (ZMod p) K) h
    simpa using hmap
  have hchar_sum : ∀ ψ : MulChar (ZMod r) K,
      (∑ e ∈ m.divisors, ψ (e : ZMod r)) =
        (m.divisors.card : K) := by
    intro ψ
    have hfiber := Finset.sum_fiberwise_of_maps_to
      (s := m.divisors) (t := Finset.range r)
      (g := fun e : ℕ => e % r)
      (h := by
        intro e he
        exact Finset.mem_range.mpr (Nat.mod_lt e hr.pos))
      (f := fun e : ℕ => ψ (e : ZMod r))
    rw [← hfiber]
    have hinner : ∀ a ∈ Finset.range r,
        (∑ e ∈ m.divisors.filter (fun e => e % r = a),
            ψ (e : ZMod r)) =
          (CRes a : K) * ψ (a : ZMod r) := by
      intro a ha
      have halt : a < r := Finset.mem_range.mp ha
      calc
        (∑ e ∈ m.divisors.filter (fun e => e % r = a),
            ψ (e : ZMod r))
            = ∑ e ∈ m.divisors.filter (fun e => e % r = a),
                ψ (a : ZMod r) := by
                  refine Finset.sum_congr rfl ?_
                  intro e he
                  have hmod : e % r = a := (Finset.mem_filter.mp he).2
                  congr 1
                  exact (ZMod.natCast_eq_natCast_iff' e a r).mpr
                    (by rw [hmod, Nat.mod_eq_of_lt halt])
        _ = (CRes a : K) * ψ (a : ZMod r) := by
              dsimp [CRes]
              rw [Finset.sum_const]
              simp [nsmul_eq_mul]
    rw [Finset.sum_congr rfl hinner]
    have hone : (∑ a ∈ Finset.range r,
        (CRes a : K) * ψ (a : ZMod r)) =
        (m.divisors.card : K) := by
      calc
        (∑ a ∈ Finset.range r,
            (CRes a : K) * ψ (a : ZMod r))
            = ∑ a ∈ Finset.range r,
                if a = 1 then (m.divisors.card : K) else 0 := by
                  refine Finset.sum_congr rfl ?_
                  intro a ha
                  by_cases ha1 : a = 1
                  · subst a
                    rw [hCK_one]
                    simp
                  · have halt : a < r := Finset.mem_range.mp ha
                    rw [hCK_zero a halt ha1]
                    simp [ha1]
        _ = ∑ a ∈ Finset.range r,
                if a = 1 then (m.divisors.card : K) else 0 := rfl
        _ = (m.divisors.card : K) := by
              rw [Finset.sum_eq_single 1]
              · simp
              · intro a ha ha1
                simp [ha1]
              · intro h1not
                exfalso
                apply h1not
                exact Finset.mem_range.mpr hr.two_le
    exact hone
  have hprime_res : ∀ q : ℕ, q.Prime → q ∣ m → q % r = 1 := by
    intro q hq hqm
    by_contra hqmod
    have hrq_dvd : ¬ r ∣ q := by
      intro hrdvd
      have hrqeq : r = q := (Nat.prime_dvd_prime_iff_eq hr hq).mp hrdvd
      exact hr_not_dvd_m (by rw [hrqeq]; exact hqm)
    let a : ZMod r := (q : ZMod r)
    have ha_ne : a ≠ 1 := by
      intro haeq
      apply hqmod
      have h' : (q : ZMod r) = ((1 : ℕ) : ZMod r) := by simpa using haeq
      have hmod := (ZMod.natCast_eq_natCast_iff' q 1 r).mp h'
      have h1r : 1 < r := by
        have hr2 : 2 ≤ r := hr.two_le
        omega
      simpa [Nat.mod_eq_of_lt h1r] using hmod
    have hq_coprime : q.Coprime r := by
      have : r.Coprime q := (hr.coprime_iff_not_dvd).mpr hrq_dvd
      exact Nat.coprime_comm.mp this
    have ha_unit : IsUnit a :=
      (ZMod.isUnit_iff_coprime q r).mpr hq_coprime
    let e := Monoid.exponent (ZMod r)ˣ
    have he_dvd : e ∣ Fintype.card (ZMod r)ˣ := Group.exponent_dvd_card
    have hcard_units : Fintype.card (ZMod r)ˣ = r - 1 := ZMod.card_units r
    have he_pos : 0 < e := Nat.pos_of_ne_zero
      (Monoid.exponent_ne_zero_of_finite (G := (ZMod r)ˣ))
    have he_le : e ≤ r - 1 := by
      have hle := Nat.le_of_dvd (Fintype.card_pos) he_dvd
      rwa [hcard_units] at hle
    have hr_le_pm1 : r ≤ p - 1 := by
      have hpos : 0 < p - 1 := by
        have hp2 : 2 ≤ p := hp.two_le
        omega
      exact Nat.le_of_dvd hpos hrp
    have he_lt_p : e < p := by omega
    have hp_not_dvd_e : ¬ p ∣ e := by
      intro hdvd
      have hle := Nat.le_of_dvd he_pos hdvd
      omega
    have he_zmod_ne : (e : ZMod p) ≠ 0 := by
      intro hzero
      exact hp_not_dvd_e ((ZMod.natCast_eq_zero_iff e p).mp hzero)
    haveI : NeZero (e : ZMod p) := ⟨he_zmod_ne⟩
    haveI : HasEnoughRootsOfUnity K e := inferInstance
    obtain ⟨χ, hχa_ne⟩ :=
      MulChar.exists_apply_ne_one_of_hasEnoughRootsOfUnity (ZMod r) K ha_ne
    let u : Kˣ := χ.toUnitHom ha_unit.unit
    have hu_val : (u : K) = χ a := by
      calc
        (u : K) = χ (ha_unit.unit : ZMod r) := MulChar.coe_toUnitHom χ ha_unit.unit
        _ = χ a := by
              have hspec : (ha_unit.unit : ZMod r) = a := ha_unit.unit_spec
              rw [hspec]
    have hu_ne_one : u ≠ 1 := by
      intro hu1
      have : χ a = 1 := by
        rw [← hu_val, hu1]
        simp
      exact hχa_ne this
    have hχpow_card : (χ a) ^ (Fintype.card (ZMod r)ˣ) = 1 := by
      have hchar := χ.pow_card_eq_one
      have hval := congrArg (fun ψ : MulChar (ZMod r) K => ψ a) hchar
      have hcard_ne : Fintype.card (ZMod r)ˣ ≠ 0 := Fintype.card_ne_zero
      rw [MulChar.pow_apply' χ hcard_ne a] at hval
      simpa [MulChar.one_apply ha_unit] using hval
    have hpow_u : u ^ (Fintype.card (ZMod r)ˣ) = 1 := by
      apply Units.ext
      rw [Units.val_pow_eq_pow_val]
      change (u : K) ^ (Fintype.card (ZMod r)ˣ) = 1
      rw [hu_val]
      exact hχpow_card
    have horder_dvd : orderOf u ∣ Fintype.card (ZMod r)ˣ :=
      orderOf_dvd_of_pow_eq_one hpow_u
    have horder_ne1 : orderOf u ≠ 1 := by
      intro h1
      exact hu_ne_one (orderOf_eq_one_iff.mp h1)
    have hdvd2 : orderOf u ∣ r - 1 := by
      rw [← hcard_units]
      exact horder_dvd
    rw [hr_sub] at hdvd2
    obtain ⟨s, _hs_le, hs_eq⟩ := (Nat.dvd_prime_pow Nat.prime_two).mp hdvd2
    have hs_pos : 0 < s := by
      by_contra hs0
      have h0 : s = 0 := Nat.eq_zero_of_not_pos hs0
      apply horder_ne1
      rw [hs_eq, h0]
      simp
    obtain ⟨t, rfl⟩ := Nat.exists_eq_succ_of_ne_zero (Nat.ne_of_gt hs_pos)
    let k := 2 ^ t
    have hkpos : k ≠ 0 := pow_ne_zero t (by norm_num)
    have hkdvd : k ∣ orderOf u := by
      rw [hs_eq]
      exact pow_dvd_pow 2 (Nat.le_succ t)
    have horder_pow : orderOf (u ^ k) = 2 := by
      rw [orderOf_pow_of_dvd (x := u) hkpos hkdvd]
      have hd_eq : orderOf u = k * 2 := by
        rw [hs_eq]
        dsimp [k]
        rw [pow_succ]
      rw [hd_eq]
      exact Nat.mul_div_cancel_left 2 (Nat.pos_of_ne_zero hkpos)
    have horder_field : orderOf (((u ^ k : Kˣ) : K)) = 2 := by
      rw [orderOf_units]
      exact horder_pow
    have hfield_neg : (((u ^ k : Kˣ) : K)) = -1 :=
      (CharP.orderOf_eq_two_iff (R := K) p hp_odd).mp horder_field
    let χ' : MulChar (ZMod r) K := χ ^ k
    have hχ'_q : χ' (q : ZMod r) = -1 := by
      dsimp [χ']
      rw [MulChar.pow_apply' χ hkpos (q : ZMod r)]
      have hq_cast : (q : ZMod r) = a := rfl
      rw [hq_cast, ← hu_val]
      rw [← Units.val_pow_eq_pow_val u k]
      exact hfield_neg
    let m1 := m / q
    have hmq_eq : m = q * m1 := (Nat.mul_div_cancel' hqm).symm
    have hq_not_dvd_m1 : ¬ q ∣ m1 := by
      intro hqm1
      have hq2 : q * q ∣ m := by
        rw [hmq_eq]
        rcases hqm1 with ⟨z, hz⟩
        rw [hz]
        exact ⟨z, by ring⟩
      have hsq := (Nat.squarefree_iff_prime_squarefree.mp hm_sq) q hq
      exact hsq hq2
    have hcop_q_m1 : q.Coprime m1 := hq.coprime_iff_not_dvd.mpr hq_not_dvd_m1
    have hsplit := sum_divisors_prime_mul hq hcop_q_m1
      (fun e : ℕ => χ' (e : ZMod r))
    rw [← hmq_eq] at hsplit
    have hsecond : (∑ e ∈ m1.divisors, χ' ((q * e : ℕ) : ZMod r)) =
        χ' (q : ZMod r) * (∑ e ∈ m1.divisors, χ' (e : ZMod r)) := by
      rw [Finset.mul_sum]
      refine Finset.sum_congr rfl ?_
      intro e he
      rw [Nat.cast_mul]
      exact map_mul χ' (q : ZMod r) (e : ZMod r)
    have hsum_zero : (∑ e ∈ m.divisors, χ' (e : ZMod r)) = 0 := by
      rw [hsplit, hsecond, hχ'_q]
      ring
    have hsum_card := hchar_sum χ'
    have hcard_zero : (m.divisors.card : K) = 0 := by
      rw [← hsum_card]
      exact hsum_zero
    exact hcard_ne_K hcard_zero
  have hmain : ∀ e : ℕ, e ∣ m → e % r = 1 := by
    intro e
    induction e using Nat.strong_induction_on with
    | h e ih =>
      intro hem
      by_cases he1 : e = 1
      · subst e
        have h1r : 1 < r := by
          have hr2 := hr.two_le
          omega
        exact Nat.mod_eq_of_lt h1r
      · have hepos : 0 < e := Nat.pos_of_dvd_of_pos hem hm_pos
        obtain ⟨q, hq, hqe⟩ := Nat.exists_prime_and_dvd he1
        have hqm : q ∣ m := dvd_trans hqe hem
        have hqmod : q % r = 1 := hprime_res q hq hqm
        let t := e / q
        have he_eq : e = q * t := (Nat.mul_div_cancel' hqe).symm
        have ht_dvd : t ∣ m := by
          have hte : t ∣ e := by
            refine ⟨q, ?_⟩
            rw [he_eq, mul_comm]
          exact dvd_trans hte hem
        have ht_lt : t < e := by
          have htpos : 0 < t := by
            by_contra ht0
            have h0 : t = 0 := Nat.eq_zero_of_not_pos ht0
            rw [h0, mul_zero] at he_eq
            omega
          have hq2 : 2 ≤ q := hq.two_le
          have heq' : e = q * t := he_eq
          nlinarith
        have ht_mod : t % r = 1 := ih t ht_lt ht_dvd
        calc
          e % r = (q * t) % r := by rw [he_eq]
          _ = (q % r) * (t % r) % r := Nat.mul_mod q t r
          _ = 1 := by
            rw [hqmod, ht_mod]
            have h1r : 1 < r := by
              have hr2 := hr.two_le
              omega
            rw [Nat.mod_eq_of_lt h1r]
  have hpmod : p % r = 1 := by
    have h1r : 1 < r := by
      have hr2 := hr.two_le
      omega
    have h : p % r = 1 % r := hpr
    simpa [Nat.mod_eq_of_lt h1r] using h
  have hn_eq' := hn_eq
  intro d hd
  have hdvdn : d ∣ n := Nat.dvd_of_mem_divisors hd
  have hdmod : d % r = 1 := by
    by_cases hpd : p ∣ d
    · let t := d / p
      have hd_eq : d = p * t := (Nat.mul_div_cancel' hpd).symm
      have ht_dvd_m : t ∣ m := by
        have h : p * t ∣ p * m := by
          rw [← hd_eq, ← hn_eq']
          exact hdvdn
        exact Nat.dvd_of_mul_dvd_mul_left hp.pos h
      have ht_mod : t % r = 1 := hmain t ht_dvd_m
      calc
        d % r = (p * t) % r := by rw [hd_eq]
        _ = (p % r) * (t % r) % r := Nat.mul_mod p t r
        _ = 1 := by
          rw [hpmod, ht_mod]
          have h1r : 1 < r := by
            have hr2 := hr.two_le
            omega
          rw [Nat.mod_eq_of_lt h1r]
    · have hdvdm : d ∣ m := by
        have hdvd_pm : d ∣ p * m := by
          rwa [hn_eq'] at hdvdn
        have hcop_dp : d.Coprime p := by
          have hpc : p.Coprime d := hp.coprime_iff_not_dvd.mpr hpd
          exact Nat.coprime_comm.mp hpc
        exact hcop_dp.dvd_of_dvd_mul_left hdvd_pm
      exact hmain d hdvdm
  show d % r = 1 % r
  rw [hdmod]
  have h1r : 1 < r := by
    have hr2 := hr.two_le
    omega
  exact (Nat.mod_eq_of_lt h1r).symm
